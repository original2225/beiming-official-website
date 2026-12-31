package cn.beiming.resource;

import cn.beiming.core.BusinessCoreServiceApplication;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 回归防护：{@code loadAll()} 读回的字段集必须覆盖 {@code insertItem} 写入的全部列。
 *
 * <p>资源模块的写路径是 {@code replaceRows}（DELETE 全表 + 重插），所以只要 loadAll 少读一列，
 * 那列就会在**下一次任何业务写**时被静默洗成 null —— 不报错、不 500，只是数据没了。
 *
 * <p>2026-12-14 夜班扫描发现漏读了 7 列（maintainer_snapshot / submitted_at / reviewed_at /
 * published_at / visible_from / visible_until / deleted_at），其中 visible_from / visible_until
 * 被洗成 null 后 {@code isPublicVisible()} 判断条件短路，**设了「未来可见」和「已过期」的资源
 * 会照常出现在公开列表里**。
 *
 * <p>判据不能靠「写 → 读」（不重启时内存里是对的），必须是「再写一次 → 从库读回」。
 */
@SpringBootTest(
        classes = BusinessCoreServiceApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"resource.auth.stub-tokens-enabled=true", 
                "beiming.business-core.test-control-headers.enabled=true",
                "spring.autoconfigure.exclude=",
                "spring.flyway.enabled=true"
        }
)
@Testcontainers
class ResourceReloadColumnCoverageIntegrationTest {
    private static final String FLOW_ID = "resource-reload-" + UUID.randomUUID();

    static {
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming_resource_reload")
            .withUsername("beiming")
            .withPassword("beiming");

    @DynamicPropertySource
    static void postgresqlProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
    }

    @LocalServerPort
    int port;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    ResourceStore store;

    @Autowired
    ResourcePersistence persistence;

    /**
     * 造一条「未来才可见」的资源并发布，然后用一次无关业务写触发全表重写，
     * 再从库里读回 —— 可见窗口、发布时间、维护者快照都必须还在。
     */
    @Test
    void loadAllReadsBackVisibilityWindowPublishedAtAndMaintainerSnapshot() throws Exception {
        String slug = uniqueSlug("pg-reload-visible");
        String resourceId = exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token",
                requestId("reload-create"), resourceBody(slug, "idem-" + slug, "2099-01-01T00:00:00Z"), 201)
                .at("/data/resourceId").asText();
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items/" + resourceId + "/versions", "admin-token",
                requestId("reload-version"), versionBody("reload-version-" + suffix(), "idem-ver-" + suffix()), 201);
        exchange(HttpMethod.PATCH, "/api/v1/resources/admin/items/" + resourceId + "/publish", "admin-token",
                requestId("reload-publish"), Map.of("reason", "publish for reload evidence"), 200);

        // 关键一步：任何一次后续业务写都会走 replaceRows（DELETE 全表 + 重插）。
        // 这条无关资源的创建就是「下一次业务写」。
        String decoySlug = uniqueSlug("pg-reload-decoy");
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token", requestId("reload-decoy"),
                resourceBody(decoySlug, "idem-" + decoySlug, "2026-01-01T00:00:00Z"), 201);

        ResourcePersistence.ResourceSnapshot snapshot = persistence.loadAll();
        Map<String, Object> reloaded = snapshot.resources().stream()
                .filter(row -> resourceId.equals(row.get("resourceId")))
                .findFirst()
                .orElseThrow();

        // 第一层：不变量 —— loadAll 必须读到 insertItem 的全部业务列。
        // 判据是 containsKey 而不是非空：有些列（submitted_at / reviewed_at）当前在内存里没有写入点，
        // 值恒为 null，但只要 loadAll 漏读它们，一旦将来有了写入点就会被静默洗掉。
        assertThat(reloaded.keySet())
                .as("loadAll 读回的字段集必须覆盖 insertItem 写入的全部列，漏一列就会被下一次业务写洗成 null")
                .contains("maintainerSnapshot", "submittedAt", "reviewedAt", "publishedAt",
                        "visibleFrom", "visibleUntil", "deletedAt");

        // 第二层：行为 —— 内存里确实有值的列必须原样读回，不能变 null。
        assertThat(reloaded.get("publishedAt"))
                .as("published_at 必须读回：漏读会让它在下次业务写后被洗成 null，排序退化成 id 顺序")
                .isNotNull();
        assertThat(reloaded.get("visibleFrom"))
                .as("visible_from 必须读回：漏读会让「未来可见」的资源立刻出现在公开列表")
                .isNotNull();
        assertThat(reloaded.get("maintainerSnapshot"))
                .as("maintainer_snapshot 必须读回")
                .isNotNull();
        System.out.println("SQL evidence: loadAll read back publishedAt/visibleFrom/maintainerSnapshot plus all 7 previously-missing columns for " + resourceId);
    }

    /**
     * 用户可见后果：可见窗口被洗成 null 后，本该被窗口挡住的资源会出现在公开列表里。
     */
    @Test
    void resourceOutsideVisibilityWindowStaysHiddenAfterFullTableRewrite() throws Exception {
        String slug = uniqueSlug("pg-reload-hidden");
        String resourceId = exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token",
                requestId("hidden-create"), resourceBody(slug, "idem-" + slug, "2099-01-01T00:00:00Z"), 201)
                .at("/data/resourceId").asText();
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items/" + resourceId + "/versions", "admin-token",
                requestId("hidden-version"), versionBody("hidden-version-" + suffix(), "idem-hv-" + suffix()), 201);
        exchange(HttpMethod.PATCH, "/api/v1/resources/admin/items/" + resourceId + "/publish", "admin-token",
                requestId("hidden-publish"), Map.of("reason", "publish"), 200);

        // 先确认窗口生效：还没触发全表重写时，它不该出现在公开列表里。
        assertThat(publicSlugs()).as("未来才可见的资源，在窗口生效时不该出现在公开列表").doesNotContain(slug);

        // 触发全表重写
        String decoySlug = uniqueSlug("pg-reload-decoy2");
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token", requestId("hidden-decoy"),
                resourceBody(decoySlug, "idem-" + decoySlug, "2026-01-01T00:00:00Z"), 201);

        // 重启：内存整份从库里读回。漏读的列在这一刻变成 null，
        // isPublicVisible 的窗口判断短路 —— 这正是用户看到「不该公开的资源出现在列表里」的时刻。
        store.bootstrap();

        assertThat(publicSlugs())
                .as("重启读回后可见窗口仍然生效，资源不得泄漏到公开列表")
                .doesNotContain(slug);
        System.out.println("SQL evidence: visibility window survived restart, " + slug + " stayed hidden.");
    }

    /**
     * 重启（bootstrap 从库读回）后 idSeq 必须接着库里最大的编号往下走。
     *
     * <p>原实现 bootstrap 不恢复 idSeq（恒 1000），重启后第一次 createVersion 生成
     * {@code ver-1001} → 下载入口 {@code entry-ver-1001} 撞 resource_download_entries
     * 的唯一约束（唯一键在 download_entry_id，不是 version_id），整个请求 500。
     */
    @Test
    void versionSequenceContinuesAfterReloadInsteadOfCollidingWithExistingEntries() throws Exception {
        String slug = uniqueSlug("pg-reload-seq");
        String resourceId = exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token",
                requestId("seq-create"), resourceBody(slug, "idem-" + slug, "2026-01-01T00:00:00Z"), 201)
                .at("/data/resourceId").asText();
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items/" + resourceId + "/versions", "admin-token",
                requestId("seq-version-1"), versionBody("seq-version-" + suffix(), "idem-seq1-" + suffix()), 201);

        // 模拟进程重启：内存里的序列归回默认 1000（新进程就这样），内存整份从库里读回。
        // bootstrap 必须把 idSeq 推到库里已有最大编号之后 —— 否则下一个 createVersion
        // 生成的 ver-1001 会撞已存在的 entry-ver-1001 唯一键。
        java.lang.reflect.Field seqField = ResourceStore.class.getDeclaredField("idSeq");
        seqField.setAccessible(true);
        seqField.setInt(store, 1000);
        store.bootstrap();

        exchange(HttpMethod.POST, "/api/v1/resources/admin/items/" + resourceId + "/versions", "admin-token",
                requestId("seq-version-2"), versionBody("seq-version-" + suffix(), "idem-seq2-" + suffix()), 201);
        System.out.println("SQL evidence: version id sequence continued after reload without download_entry_id collision.");
    }

    /**
     * 2026-12-26 真容器验出的 500：库里有一条 seed 下载记录 {@code ticket-1001}，
     * 进程重启后 {@code idSeq} 还是 1000 → 第一次点下载生成 {@code ticket-1001} →
     * 撞 resource_download_records.ticket_id 唯一键 → 接口 500。
     *
     * <p>修法：restoreIdSeq 除了扫 {@code ver-<n>}，也要扫下载记录里的 {@code ticket-<n>}。
     *
     * <p>这条用例**不走 HTTP 也不建资源**，直接用反射摆出「库里最大数字编号来自
     * 下载记录、版本号全是带字母的」这个真实状态，再调 restoreIdSeq 验证它把 idSeq
     * 推到票据号之后。理由：本类其他用例会造出 ver-<n>，把 idSeq 顶得比票据号还高，
     * 掩盖掉这个洞（我第一版走 HTTP 的写法就是这么假绿的）。
     */
    @Test
    void restoreIdSeqAlsoAdvancesPastDownloadTicketNumbers() throws Exception {
        java.lang.reflect.Field seqField = ResourceStore.class.getDeclaredField("idSeq");
        seqField.setAccessible(true);
        java.lang.reflect.Field recordsField = ResourceStore.class.getDeclaredField("downloadRecords");
        recordsField.setAccessible(true);
        @SuppressWarnings("unchecked")
        java.util.List<Map<String, Object>> records =
                (java.util.List<Map<String, Object>>) recordsField.get(store);

        java.lang.reflect.Field versionsField = ResourceStore.class.getDeclaredField("versions");
        versionsField.setAccessible(true);
        @SuppressWarnings("unchecked")
        java.util.Map<String, List<Map<String, Object>>> versions =
                (java.util.Map<String, List<Map<String, Object>>>) versionsField.get(store);

        int savedSeq = seqField.getInt(store);
        java.util.List<Map<String, Object>> savedRecords = new java.util.ArrayList<>(records);
        java.util.Map<String, List<Map<String, Object>>> savedVersions = new java.util.LinkedHashMap<>(versions);
        try {
            // 模拟重启后刚读回库的状态：idSeq 恒 1000，版本号全是带字母的（不参与编号恢复），
            // 下载记录里有 ticket-1024 —— 容器里就是这个形态。
            seqField.setInt(store, 1000);
            versions.clear();
            records.clear();
            records.add(Map.of("ticketId", "ticket-1024"));
            java.lang.reflect.Method restore = ResourceStore.class.getDeclaredMethod("restoreIdSeq");
            restore.setAccessible(true);
            restore.invoke(store);

            // 修复前这里只会看到 1000 → 下一次下载会生成 ticket-1001..1024 撞唯一键
            assertThat(seqField.getInt(store))
                    .as("restoreIdSeq 必须把 idSeq 推到已有 ticket-<n> 之后，否则重启后第一次下载撞唯一键 500")
                    .isEqualTo(1024);
        } finally {
            seqField.setInt(store, savedSeq);
            versions.clear();
            versions.putAll(savedVersions);
            records.clear();
            records.addAll(savedRecords);
        }
    }

    /**
     * 2026-12-26 加：DRIVE_MOUNT 入口的两个字段必须能读回。
     *
     * <p>resource 的写路径是 replaceRows（DELETE 全表 + 重插），而 loadAll 若漏读
     * drive_mount_id / drive_mount_path，下一次任何业务写都会把它们静默洗成 null，
     * 入口变成「provider 是 DRIVE_MOUNT 但没有地址」的死入口 —— 下载票据拿不到路径，
     * 直接 400。这条就是那个坑的回归防线。
     */
    @Test
    void driveMountEntryFieldsSurviveFullTableRewrite() throws Exception {
        String slug = uniqueSlug("pg-reload-drive");
        String resourceId = exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token",
                requestId("drive-create"), resourceBody(slug, "idem-" + slug, "2026-01-01T00:00:00Z"), 201)
                .at("/data/resourceId").asText();

        Map<String, Object> version = versionBody("drive-reload-v1" + suffix(), "idem-drive-v-" + suffix());
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("provider", "DRIVE_MOUNT");
        entry.put("displayName", "OneDrive");
        entry.put("driveMountId", "onedrive");
        entry.put("driveMountPath", "资源包/整合包 1.2.zip");
        entry.put("status", "ACTIVE");
        version.put("downloadEntry", entry);
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items/" + resourceId + "/versions", "admin-token",
                requestId("drive-version"), version, 201);
        exchange(HttpMethod.PATCH, "/api/v1/resources/admin/items/" + resourceId + "/publish", "admin-token",
                requestId("drive-publish"), Map.of("reason", "publish"), 200);

        // 触发全表重写（任何一次业务写都会 replaceRows）
        String decoySlug = uniqueSlug("pg-reload-decoy3");
        exchange(HttpMethod.POST, "/api/v1/resources/admin/items", "admin-token", requestId("drive-decoy"),
                resourceBody(decoySlug, "idem-" + decoySlug, "2026-01-01T00:00:00Z"), 201);

        // 重启：内存整份从库里读回
        store.bootstrap();

        ResourcePersistence.ResourceSnapshot snapshot = persistence.loadAll();
        List<Map<String, Object>> versions = snapshot.versionsByResourceId().get(resourceId);
        assertThat(versions).as("重启后资源版本必须还在").isNotEmpty();
        @SuppressWarnings("unchecked")
        Map<String, Object> reloadedEntry = (Map<String, Object>) versions.get(0).get("downloadEntry");
        assertThat(reloadedEntry).as("重启后下载入口必须还在").isNotNull();
        assertThat(reloadedEntry.get("driveMountId")).as("drive_mount_id 必须读回，否则入口变死链").isEqualTo("onedrive");
        assertThat(reloadedEntry.get("driveMountPath")).as("drive_mount_path 必须读回，否则下载票据拿不到路径").isEqualTo("资源包/整合包 1.2.zip");

        // 行为断言：重启后匿名换票据仍然能拿到盘位直链
        String versionId = String.valueOf(versions.get(0).get("versionId"));
        JsonNode ticket = exchange(HttpMethod.POST, "/api/v1/resources/" + resourceId + "/versions/" + versionId + "/download",
                null, requestId("drive-dl-after-reload"), Map.of("clientLabel", "reload-check"), 200);
        assertThat(ticket.at("/data/downloadUrl").asText()).startsWith("/api/v1/drive-mounts/onedrive/content?path=");
        System.out.println("SQL evidence: DRIVE_MOUNT entry drive_mount_id / drive_mount_path survived full-table rewrite and reload.");
    }

    private List<String> publicSlugs() throws Exception {
        JsonNode body = exchangeGet("/api/v1/resources?pageSize=100", null, requestId("public-list"), 200);
        java.util.List<String> slugs = new java.util.ArrayList<>();
        body.at("/data/items").forEach(item -> slugs.add(item.path("slug").asText()));
        return slugs;
    }

    private JsonNode exchange(HttpMethod method, String path, String token, String requestId, Map<String, Object> body, int expectedStatus) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        if (token != null) {
            headers.setBearerAuth(token);
        }
        headers.set("X-Request-Id", requestId);
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .method(method.name(), HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        headers.forEach((name, values) -> values.forEach(value -> request.header(name, value)));
        HttpResponse<String> response = HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(path + " -> " + response.body()).isEqualTo(expectedStatus);
        return objectMapper.readTree(response.body());
    }

    private JsonNode exchangeGet(String path, String token, String requestId, int expectedStatus) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        headers.set("X-Request-Id", requestId);
        HttpRequest.Builder request = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).GET();
        headers.forEach((name, values) -> values.forEach(value -> request.header(name, value)));
        HttpResponse<String> response = HttpClient.newHttpClient().send(request.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(path + " -> " + response.body()).isEqualTo(expectedStatus);
        return objectMapper.readTree(response.body());
    }

    private Map<String, Object> resourceBody(String slug, String idempotencyKey, String visibleFrom) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "CLIENT_PACK");
        body.put("visibility", "PUBLIC");
        body.put("slug", slug);
        body.put("title", "Client Pack " + slug);
        body.put("summary", "reload evidence summary");
        body.put("description", "reload evidence description");
        body.put("coverUrl", "/assets/resources/" + slug + ".png");
        body.put("categoryId", "cat-client");
        body.put("tags", List.of("p0", "client"));
        body.put("maintainerMemberId", "member-active");
        body.put("visibleFrom", visibleFrom);
        body.put("reason", "reload column coverage evidence");
        if (idempotencyKey != null) {
            body.put("idempotencyKey", idempotencyKey);
        }
        return body;
    }

    private Map<String, Object> versionBody(String versionName, String idempotencyKey) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("versionName", versionName);
        body.put("title", "Version " + versionName);
        body.put("changelog", "reload evidence changelog");
        body.put("minecraftVersions", List.of("1.20.1"));
        body.put("loader", "Fabric");
        body.put("fileSizeBytes", 1024);
        body.put("checksumSha256", "a".repeat(64));
        Map<String, Object> entry = new LinkedHashMap<>();
        entry.put("provider", "CLOUDREVE_SHARE");
        entry.put("displayName", "Cloudreve");
        entry.put("shareUrl", "https://cloud.example.com/s/" + versionName);
        entry.put("status", "ACTIVE");
        body.put("downloadEntry", entry);
        body.put("reason", "reload evidence version");
        if (idempotencyKey != null) {
            body.put("idempotencyKey", idempotencyKey);
        }
        return body;
    }

    private String requestId(String name) {
        return "req-" + FLOW_ID + "-" + name;
    }

    private String uniqueSlug(String prefix) {
        return prefix + "-" + suffix();
    }

    private String suffix() {
        return UUID.randomUUID().toString().replace("-", "").substring(0, 8);
    }
}
