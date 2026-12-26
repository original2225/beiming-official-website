package cn.beiming.auth;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import cn.beiming.core.BusinessCoreServiceApplication;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 游戏账号绑定：注册不绑、个人中心绑、绑定要落库、重启能读回。
 *
 * <p>2026-11-27 两次修正都体现在这里：
 * <ol>
 *   <li>第一版把绑定塞进注册 —— 查到库里没写、重启就丢，于是补了持久化。</li>
 *   <li>随后确认「注册时绑」本身就是错的：注册只填名字只是「声称」，
 *       服务端查得到名字存在，不等于这个人拥有它（任何人填 Notch 都能认领 Notch）。
 *       所以注册阶段一律不绑，绑定挪到 PUT /me/minecraft-binding。</li>
 * </ol>
 */
@Testcontainers
@SpringBootTest(
        classes = BusinessCoreServiceApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "beiming.business-core.test-control-headers.enabled=true",
                "spring.autoconfigure.exclude=",
                "spring.flyway.enabled=true"
        }
)
class RegisterMinecraftBindingPersistenceTest {

    static {
        // Docker Desktop 的 npipe 需要显式 API 版本，否则 Testcontainers 连不上
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming_mcbind")
            .withUsername("beiming")
            .withPassword("beiming");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
    }

    @Autowired
    TestRestTemplate http;
    @LocalServerPort
    int port;
    @Autowired
    JdbcTemplate jdbc;
    @Autowired
    AuthStore store;
    @Autowired
    ObjectMapper mapper;

    private ResponseEntity<String> postRegister(Map<String, Object> body) {
        // 注册从 2026-12-01 起强制绑邮箱（花蝉要「注册就绑、以后能用邮箱登录」）。
        // 测试环境没有发信通道，所以在这里统一把码塞进内存表、把邮箱补进请求体，
        // 各用例只管自己真正想测的字段。
        java.util.LinkedHashMap<String, Object> enriched = new java.util.LinkedHashMap<>(body);
        String username = String.valueOf(body.get("username"));
        String email = "1" + Math.abs((long) username.hashCode()) % 1_000_000_000L + "@qq.com";
        store.seedEmailCodeForTests(email, "123456");
        enriched.put("email", email);
        enriched.put("emailCode", "123456");
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return http.postForEntity("/api/v1/auth/register",
                new HttpEntity<>(enriched, headers), String.class);
    }
    private ResponseEntity<String> post(String path, Map<String, Object> body) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        return http.postForEntity(path, new HttpEntity<>(body, headers), String.class);
    }

    private ResponseEntity<String> putWithToken(String path, Map<String, Object> body, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        return http.exchange(path, org.springframework.http.HttpMethod.PUT,
                new HttpEntity<>(body, headers), String.class);
    }

    /**
     * PATCH 辅助：TestRestTemplate 默认的 JDK 客户端不发 PATCH
     * （java.net.ProtocolException: Invalid HTTP method: PATCH），
     * 所以 PATCH 走 java.net.http.HttpClient，和 activity 模块的测试同一套做法。
     */
    private ResponseEntity<String> patchWithToken(String path, Map<String, Object> body, String token) throws Exception {
        java.net.http.HttpRequest request = java.net.http.HttpRequest.newBuilder(
                        java.net.URI.create("http://127.0.0.1:" + port + path))
                .method("PATCH", java.net.http.HttpRequest.BodyPublishers.ofString(mapper.writeValueAsString(body)))
                .header("Content-Type", "application/json")
                .header("Authorization", "Bearer " + token)
                .build();
        java.net.http.HttpResponse<String> response = java.net.http.HttpClient.newHttpClient()
                .send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
        return ResponseEntity.status(response.statusCode()).body(response.body());
    }

    /** 登录拿 token（额度接口要管理员身份，走真实登录）。 */
    private String loginToken(String username, String password) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        ResponseEntity<String> response = http.postForEntity("/api/v1/auth/login",
                new HttpEntity<>(Map.of("username", username, "password", password), headers), String.class);
        assertThat(response.getStatusCode().value()).as("登录: %s", response.getBody()).isEqualTo(200);
        return mapper.readTree(response.getBody()).path("data").path("accessToken").asText();
    }

    private ResponseEntity<String> getWithToken(String path, String token) {
        HttpHeaders headers = new HttpHeaders();
        headers.setBearerAuth(token);
        return http.exchange(path, org.springframework.http.HttpMethod.GET,
                new HttpEntity<>(headers), String.class);
    }


    @Test
    @DisplayName("MCBIND-001 注册阶段即便传了 minecraftName 也绝不产生绑定")
    void registerNeverBindsEvenIfMinecraftNameGiven() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-1", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");

        ResponseEntity<String> response = postRegister(Map.of(
                "username", "bindoff1",
                "displayName", "绑定离线一",
                "password", "ab12CD",
                "invitationCode", "PLAYER-CODE-1",
                // 老客户端可能还在传这两个字段，服务端必须无视
                "minecraftName", "bindoff1",
                "minecraftPlatform", "OFFLINE"));
        assertThat(response.getStatusCode().value())
                .as("响应体: %s", response.getBody()).isEqualTo(201);

        JsonNode root = mapper.readTree(response.getBody());
        String userId = root.path("data").path("user").path("id").asText();

        // 接口返回里不能带绑定
        JsonNode binding = root.path("data").path("user").path("minecraftBinding");
        assertThat(binding.isNull() || binding.isMissingNode())
                .as("注册返回不应带 minecraftBinding，实际: %s", root.path("data").path("user"))
                .isTrue();

        // 库里也不能有
        Integer count = jdbc.queryForObject(
                "SELECT count(*) FROM auth_minecraft_bindings WHERE user_id = ?", Integer.class, userId);
        assertThat(count).as("注册阶段不应写入任何绑定").isZero();
    }

    @Test
    @DisplayName("MCBIND-002 个人中心绑定后必须落进 auth_minecraft_bindings")
    void bindingViaProfileIsPersisted() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-1", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");

        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "centerbind1",
                "displayName", "个人中心一号",
                "password", "ab12CD",
                "invitationCode", "PLAYER-CODE-1"));
        assertThat(reg.getStatusCode().value()).as("响应体: %s", reg.getBody()).isEqualTo(201);
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();
        String userId = mapper.readTree(reg.getBody()).path("data").path("user").path("id").asText();

        // 离线平台不联网，适合当确定性用例
        ResponseEntity<String> bind = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "centerbind1", "minecraftPlatform", "OFFLINE"), token);
        assertThat(bind.getStatusCode().value()).as("绑定响应: %s", bind.getBody()).isEqualTo(200);

        Map<String, Object> row = jdbc.queryForMap(
                "SELECT minecraft_id, minecraft_uuid FROM auth_minecraft_bindings WHERE user_id = ?", userId);
        assertThat(row.get("minecraft_id")).isEqualTo("centerbind1");
        assertThat(row.get("minecraft_uuid"))
                .isEqualTo(MinecraftIdentityResolver.offlineUuid("centerbind1"));
    }

    @Test
    @DisplayName("MCBIND-003 个人中心绑定后重启（重新 hydrate）仍能读回")
    void bindingSurvivesReload() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-1", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");

        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "reload1",
                "displayName", "重载一号",
                "password", "ab12CD",
                "invitationCode", "PLAYER-CODE-1"));
        assertThat(reg.getStatusCode().value()).as("响应体: %s", reg.getBody()).isEqualTo(201);
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();

        putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "reload1", "minecraftPlatform", "OFFLINE"), token);

        // 模拟「进程重启」：不动数据库，只清内存索引，再走一遍启动加载。
        // 不能调 store.reset()——它会连库一起清。
        store.clearUserIndexesForReloadTest();
        store.seedLocalDevDataIfEmpty();

        ResponseEntity<String> login = post("/api/v1/auth/login",
                Map.of("username", "reload1", "password", "ab12CD"));
        String freshToken = mapper.readTree(login.getBody()).path("data").path("accessToken").asText();
        ResponseEntity<String> me = getWithToken("/api/v1/auth/me", freshToken);
        String boundName = mapper.readTree(me.getBody()).path("data")
                .path("minecraftBinding").path("minecraftId").asText();
        assertThat(boundName).as("重启后 /me 应仍带出绑定，实际响应: %s", me.getBody())
                .isEqualTo("reload1");
    }

    @Test
    @DisplayName("MCBIND-004 平台上查不到该昵称时返回 43102，不静默绑定")
    void unknownIdentityIsRejected() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-1", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");

        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "notfound1",
                "displayName", "查无此人一",
                "password", "ab12CD",
                "invitationCode", "PLAYER-CODE-1"));
        assertThat(reg.getStatusCode().value()).as("响应体: %s", reg.getBody()).isEqualTo(201);
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();

        // BEIMING 站实测 523 不可达，Mojang 查不存在的人也是 404，都该判「查不到身份」
        ResponseEntity<String> bind = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "zz_no_such_player_9999", "minecraftPlatform", "BEIMING"), token);
        assertThat(bind.getStatusCode().value())
                .as("查不到应返回 400/43102，实际: %s", bind.getBody()).isEqualTo(400);
        assertThat(bind.getBody()).contains("43102");
    }

    @Test
    @DisplayName("MCBIND-005 同一游戏身份不能被两个站内账号绑定")
    void duplicateBindingIsRejected() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-1", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");

        ResponseEntity<String> regA = postRegister(Map.of(
                "username", "dupfirst1", "displayName", "先绑一号",
                "password", "ab12CD", "invitationCode", "PLAYER-CODE-1"));
        assertThat(regA.getStatusCode().value()).as("响应体: %s", regA.getBody()).isEqualTo(201);
        String tokenA = mapper.readTree(regA.getBody()).path("data").path("accessToken").asText();

        ResponseEntity<String> regB = postRegister(Map.of(
                "username", "dupsecond1", "displayName", "后绑一号",
                "password", "ab12CD", "invitationCode", "PLAYER-CODE-1"));
        assertThat(regB.getStatusCode().value()).as("响应体: %s", regB.getBody()).isEqualTo(201);
        String tokenB = mapper.readTree(regB.getBody()).path("data").path("accessToken").asText();

        putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "sameplayer1", "minecraftPlatform", "OFFLINE"), tokenA);

        ResponseEntity<String> second = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "sameplayer1", "minecraftPlatform", "OFFLINE"), tokenB);
        assertThat(second.getStatusCode().value())
                .as("同一个游戏身份重复绑定应被拒，实际: %s", second.getBody())
                .isEqualTo(409);
        assertThat(second.getBody()).contains("43115");
    }

    // ---------- 多游戏账号绑定（2026-12-26 花蝉） ----------

    /** 花蝉：「游戏账号可以绑定多个,比如多个正版账号或者几个外置皮肤站账号」。 */
    @Test
    @DisplayName("MCBIND-006 首个绑定免费，第二个起要授权码，授权后可绑第二个并列出两个")
    void multipleBindingsRequireGrantAndListAll() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-2", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");
        // 一张绑定授权码：maxUses=2 → 能授权两次新增绑定
        store.seedInvitation("BIND-GRANT-1", "BINDING",
                java.util.Set.of(), java.util.Set.of(), 2, null, "owner");

        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "multibind1", "displayName", "多绑一号",
                "password", "ab12CD", "invitationCode", "PLAYER-CODE-2"));
        assertThat(reg.getStatusCode().value()).as("响应体: %s", reg.getBody()).isEqualTo(201);
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();

        // 第一个绑定：免费
        ResponseEntity<String> first = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "firstmc1", "minecraftPlatform", "OFFLINE"), token);
        assertThat(first.getStatusCode().value()).as("首个绑定应免费，实际: %s", first.getBody()).isEqualTo(200);

        // 第二个绑定：不带授权 → 403/42105
        ResponseEntity<String> noGrant = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "secondmc1", "minecraftPlatform", "OFFLINE"), token);
        assertThat(noGrant.getStatusCode().value()).as("没授权应被拒，实际: %s", noGrant.getBody()).isEqualTo(403);
        assertThat(noGrant.getBody()).contains("42105");

        // 带 BINDING 码 → 成功
        ResponseEntity<String> withGrant = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "secondmc1", "minecraftPlatform", "OFFLINE",
                        "bindingGrantCode", "BIND-GRANT-1"), token);
        assertThat(withGrant.getStatusCode().value()).as("带授权码应成功，实际: %s", withGrant.getBody()).isEqualTo(200);

        // 列表返回两个，且第一个是主绑定
        ResponseEntity<String> list = getWithToken("/api/v1/auth/me/minecraft-bindings", token);
        assertThat(list.getStatusCode().value()).as("列表: %s", list.getBody()).isEqualTo(200);
        JsonNode items = mapper.readTree(list.getBody()).path("data");
        assertThat(items.isArray()).isTrue();
        assertThat(items).hasSize(2);
        assertThat(items.get(0).path("primary").asBoolean()).isTrue();
        assertThat(items.get(1).path("primary").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("MCBIND-007 管理员放行的额度可直接用于新增绑定")
    void allowanceAllowsExtraBindingWithoutCode() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-3", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");
        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "allowbind1", "displayName", "额度一号",
                "password", "ab12CD", "invitationCode", "PLAYER-CODE-3"));
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();
        String userId = mapper.readTree(reg.getBody()).path("data").path("user").path("id").asText();

        putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "allowmc1", "minecraftPlatform", "OFFLINE"), token);

        // 管理员给 1 点额度
        String ownerToken = loginToken("owner", "Password12345");
        ResponseEntity<String> grant = patchWithToken("/api/v1/auth/admin/users/" + userId + "/binding-allowance",
                Map.of("delta", 1, "reason", "测试放行"), ownerToken);
        assertThat(grant.getStatusCode().value()).as("额度接口: %s", grant.getBody()).isEqualTo(200);

        ResponseEntity<String> second = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "allowmc2", "minecraftPlatform", "OFFLINE"), token);
        assertThat(second.getStatusCode().value()).as("有额度应直接放行，实际: %s", second.getBody()).isEqualTo(200);
    }

    @Test
    @DisplayName("MCBIND-008 解绑主绑定后自动把最早的那个提为主绑定")
    void unbindPrimaryPromotesNextAndDeleteRemovesRow() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-4", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");
        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "unbindmulti1", "displayName", "解绑一号",
                "password", "ab12CD", "invitationCode", "PLAYER-CODE-4"));
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();

        String userId = mapper.readTree(reg.getBody()).path("data").path("user").path("id").asText();
        // 用管理员额度把第二个也绑上（额度路，不依赖 BINDING 码）
        patchWithToken("/api/v1/auth/admin/users/" + userId + "/binding-allowance",
                Map.of("delta", 2, "reason", "测试放行"), loginToken("owner", "Password12345"));
        putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "ubmc1", "minecraftPlatform", "OFFLINE"), token);
        putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "ubmc2", "minecraftPlatform", "OFFLINE"), token);

        JsonNode items = mapper.readTree(getWithToken("/api/v1/auth/me/minecraft-bindings", token).getBody()).path("data");
        assertThat(items).hasSize(2);
        String primaryId = items.get(0).path("bindingId").asText();

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        ResponseEntity<String> del = http.exchange("/api/v1/auth/me/minecraft-bindings/" + primaryId,
                org.springframework.http.HttpMethod.DELETE,
                new HttpEntity<>(Map.of("reason", "换号"), headers), String.class);
        assertThat(del.getStatusCode().value()).as("解绑: %s", del.getBody()).isEqualTo(200);

        JsonNode after = mapper.readTree(getWithToken("/api/v1/auth/me/minecraft-bindings", token).getBody()).path("data");
        assertThat(after).hasSize(1);
        assertThat(after.get(0).path("primary").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("MCBIND-009 绑到第 9 个被拒（上限 8）")
    void tooManyBindingsRejected() throws Exception {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-5", "PLAYER",
                java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");
        ResponseEntity<String> reg = postRegister(Map.of(
                "username", "toomanybind1", "displayName", "多绑上限",
                "password", "ab12CD", "invitationCode", "PLAYER-CODE-5"));
        String token = mapper.readTree(reg.getBody()).path("data").path("accessToken").asText();
        String userId = mapper.readTree(reg.getBody()).path("data").path("user").path("id").asText();
        patchWithToken("/api/v1/auth/admin/users/" + userId + "/binding-allowance",
                Map.of("delta", 50, "reason", "测试放行"), loginToken("owner", "Password12345"));

        for (int i = 0; i < 8; i++) {
            ResponseEntity<String> r = putWithToken("/api/v1/auth/me/minecraft-binding",
                    Map.of("minecraftName", "capmc" + i, "minecraftPlatform", "OFFLINE"), token);
            assertThat(r.getStatusCode().value()).as("第 %d 个应成功: %s", i + 1, r.getBody()).isEqualTo(200);
        }
        ResponseEntity<String> ninth = putWithToken("/api/v1/auth/me/minecraft-binding",
                Map.of("minecraftName", "capmc9", "minecraftPlatform", "OFFLINE"), token);
        assertThat(ninth.getStatusCode().value()).as("第 9 个应被拒，实际: %s", ninth.getBody()).isEqualTo(409);
        assertThat(ninth.getBody()).contains("43117");
    }
}
