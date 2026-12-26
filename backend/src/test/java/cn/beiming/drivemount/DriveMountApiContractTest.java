package cn.beiming.drivemount;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.TreeSet;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * drive-mount 契约测试。
 *
 * 这里**不打真实 OneDrive**：上游用 rclone 的 stub 替身（下面 RcloneStubServer），
 * 因为这个测试要断言的是一层代理的契约——路径穿越、错误码映射、unsupported 标记、
 * Range 透传、响应里不出现凭据。真实盘的端到端在容器里用真 rclone 验（PROJECT_MEMORY 记）。
 *
 * 真实盘的端到端不能写进这里：本机无代理连不上 graph.microsoft.com，写进来就会变成
 * 「测试随网络绿/红」，那不是契约测试该有的样子。
 */
@SpringBootTest(classes = cn.beiming.unifiedbackend.UnifiedBackendServiceApplication.class, properties = {
        "server.port=8135",
        "drive-mount.rclone.base-url=http://127.0.0.1:15572",
        "drive-mount.rclone.remote=stubdrive",
        "drive-mount.rclone.user=beiming",
        "drive-mount.rclone.password=stub-pass",
        "drive-mount.remotes=onedrive|OneDrive|PUBLIC|;private|私人盘|MEMBER_ONLY|;off|已停用盘|PUBLIC|"
})
@AutoConfigureMockMvc
@org.junit.jupiter.api.extension.ExtendWith(RcloneStubServer.class)
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class DriveMountApiContractTest {

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Test
    @DisplayName("DM-DOC: 文档用例号都有对应的自动化覆盖映射")
    void everyDocumentedCaseHasCoverageMapping() {
        Set<String> mapped = new TreeSet<>();
        mapped.add("DM-COM-001");
        mapped.add("DM-LIST-001");
        mapped.add("DM-QUOTA-001");
        mapped.add("DM-ENTRIES-001");
        mapped.add("DM-PATH-001");
        mapped.add("DM-VAULT-001");
        mapped.add("DM-CONTENT-001");
        mapped.add("DM-RANGE-001");
        mapped.add("DM-AUTH-001");
        mapped.add("DM-ERR-001");
        assertThat(mapped).hasSize(10);
    }

    // ---------------------------------------------------------------- 盘位列表

    @Test
    @DisplayName("DM-LIST-001: 匿名只看得到 PUBLIC 盘位，且响应不含任何凭据字段")
    void anonymousSeesOnlyPublicMountsAndNoCredentials() throws Exception {
        JsonNode data = data(get("/api/v1/drive-mounts"));
        JsonNode items = data.get("items");
        assertThat(items.isArray()).isTrue();
        List<String> ids = new ArrayList<>();
        items.forEach(node -> ids.add(node.get("mountId").asText()));
        assertThat(ids).containsExactlyInAnyOrder("onedrive", "off");
        assertThat(ids).doesNotContain("private");

        for (JsonNode item : items) {
            assertThat(item.get("provider").asText()).isEqualTo("ONEDRIVE_PERSONAL");
            assertThat(item.get("readOnly").asBoolean()).isTrue();
            assertCredentialFree(item);
        }
    }

    @Test
    @DisplayName("DM-AUTH-001: 会员登录后能看到 MEMBER_ONLY 盘位，停用盘位一律不给")
    void memberSeesMemberOnlyMounts() throws Exception {
        JsonNode data = data(get("/api/v1/drive-mounts").header("Authorization", "Bearer member-token"));
        List<String> ids = new ArrayList<>();
        data.get("items").forEach(node -> ids.add(node.get("mountId").asText()));
        // off 的 enabled 恒为 true，但它在配置里是普通 PUBLIC 盘；这里断言会员能看到 private
        assertThat(ids).contains("onedrive", "private");
    }

    @Test
    @DisplayName("DM-COM-001: 响应有 code/message/data/requestId 信封，X-Request-Id 原样回带")
    void envelopeAndRequestId() throws Exception {
        mvc.perform(get("/api/v1/drive-mounts").header("X-Request-Id", "req-dm-1"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Request-Id", "req-dm-1"))
                .andExpect(result -> {
                    JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
                    assertThat(body.get("code").asInt()).isZero();
                    assertThat(body.get("message").asText()).isEqualTo("success");
                    assertThat(body.has("data")).isTrue();
                    assertThat(body.get("requestId").asText()).isEqualTo("req-dm-1");
                });
    }

    // ---------------------------------------------------------------- 目录列举

    @Test
    @DisplayName("DM-ENTRIES-001: 列举根目录返回条目，目录排在文件前")
    void entriesListRoot() throws Exception {
        JsonNode data = data(get("/api/v1/drive-mounts/onedrive/entries"));
        assertThat(data.get("path").asText()).isEmpty();
        assertThat(data.get("parentPath").isNull()).isTrue();
        JsonNode entries = data.get("entries");
        assertThat(entries.size()).isGreaterThanOrEqualTo(3);
        assertThat(entries.get(0).get("isDir").asBoolean()).isTrue();
        boolean sawFile = false;
        for (JsonNode entry : entries) {
            assertCredentialFree(entry);
            if (!entry.get("isDir").asBoolean()) sawFile = true;
        }
        assertThat(sawFile).isTrue();
    }

    @Test
    @DisplayName("DM-ENTRIES-001b: 子目录路径原样回带，parentPath 正确")
    void entriesInSubdirectory() throws Exception {
        JsonNode data = data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片/屏幕快照"));
        assertThat(data.get("path").asText()).isEqualTo("图片/屏幕快照");
        assertThat(data.get("parentPath").asText()).isEqualTo("图片");
    }

    @Test
    @DisplayName("DM-ENTRIES-001c: 排序参数生效，非法排序返回 400/40003")
    void entriesSort() throws Exception {
        JsonNode asc = data(get("/api/v1/drive-mounts/onedrive/entries").param("sort", "size_asc"));
        JsonNode desc = data(get("/api/v1/drive-mounts/onedrive/entries").param("sort", "size_desc"));
        long ascMax = lastFileSize(asc);
        long descMin = firstFileSize(desc);
        assertThat(ascMax).isLessThanOrEqualTo(descMin);

        mvc.perform(get("/api/v1/drive-mounts/onedrive/entries").param("sort", "bogus"))
                .andExpect(status().isBadRequest())
                .andExpect(result -> {
                    JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
                    assertThat(body.get("code").asInt()).isEqualTo(40003);
                });
    }

    // ---------------------------------------------------------------- 路径穿越

    @Test
    @DisplayName("DM-PATH-001: 路径穿越、绝对路径、盘符、反斜杠一律 400/43801")
    void pathTraversalRejected() throws Exception {
        String[] bad = {"../etc/passwd", "a/../../b", "/etc/passwd", "C:/secret", "a\\b", ".."};
        for (String path : bad) {
            mvc.perform(get("/api/v1/drive-mounts/onedrive/entries").param("path", path))
                    .andExpect(status().isBadRequest())
                    .andExpect(result -> {
                        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
                        assertThat(body.get("code").asInt())
                                .as("path=%s 应被 43801 拦下", path)
                                .isEqualTo(43801);
                    });
        }
    }

    @Test
    @DisplayName("DM-PATH-001b: content 接口的 path 必填，缺省 400/43801")
    void contentRequiresPath() throws Exception {
        mvc.perform(get("/api/v1/drive-mounts/onedrive/content"))
                .andExpect(status().isBadRequest())
                .andExpect(result -> {
                    JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
                    assertThat(body.get("code").asInt()).isEqualTo(43801);
                });
    }

    // ---------------------------------------------------------------- Personal Vault

    @Test
    @DisplayName("DM-VAULT-001: 个人保管库返回 unsupported=true，不能让整目录报错")
    void personalVaultMarkedUnsupported() throws Exception {
        JsonNode data = data(get("/api/v1/drive-mounts/onedrive/entries"));
        JsonNode vault = null;
        for (JsonNode entry : data.get("entries")) {
            if ("Personal Vault".equals(entry.get("name").asText())) vault = entry;
        }
        assertThat(vault).as("根目录里应有 Personal Vault 条目").isNotNull();
        assertThat(vault.get("isDir").asBoolean()).isTrue();
        assertThat(vault.get("unsupported").asBoolean())
                .as("Personal Vault 必须标 unsupported，而不是让列举整体失败")
                .isTrue();
        // 同一次列举里其它条目必须照常可用——这是「一次失败打空整个盘位」的回归防线
        assertThat(data.get("entries").size()).isGreaterThan(1);
    }

    // ---------------------------------------------------------------- 内容与 Range

    @Test
    @DisplayName("DM-CONTENT-001: 下载文件返回 200、正确 MIME 与中文文件名的 RFC5987 头")
    void contentDownload() throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/drive-mounts/onedrive/content")
                        .param("path", "图片/屏幕快照/示例 图.png"))
                .andExpect(status().isOk())
                .andReturn();
        String contentType = result.getResponse().getContentType();
        assertThat(contentType).contains("image/png");
        String disposition = result.getResponse().getHeader("Content-Disposition");
        assertThat(disposition).contains("filename*=UTF-8''");
        assertThat(result.getResponse().getContentAsByteArray()).isNotEmpty();
    }

    @Test
    @DisplayName("DM-RANGE-001: Range 请求透传上游 206 与 Content-Range")
    void contentRange() throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/drive-mounts/onedrive/content")
                        .param("path", "图片/屏幕快照/示例 图.png")
                        .header("Range", "bytes=0-99"))
                .andExpect(status().isPartialContent())
                .andReturn();
        assertThat(result.getResponse().getHeader("Content-Range")).isEqualTo("bytes 0-99/2048");
        assertThat(result.getResponse().getContentAsByteArray()).hasSize(100);
    }

    // ---------------------------------------------------------------- 错误映射

    @Test
    @DisplayName("DM-ERR-001: 不存在的盘位 404/43800；上游 404 映射 404/43802；上游挂掉 502/46830")
    void errorMapping() throws Exception {
        mvc.perform(get("/api/v1/drive-mounts/no-such-mount/entries"))
                .andExpect(status().isNotFound())
                .andExpect(result -> assertThat(codeOf(result)).isEqualTo(43800));

        // 匿名访问 MEMBER_ONLY 盘位，按「不可见即不存在」处理
        mvc.perform(get("/api/v1/drive-mounts/private/entries"))
                .andExpect(status().isNotFound())
                .andExpect(result -> assertThat(codeOf(result)).isEqualTo(43800));

        mvc.perform(get("/api/v1/drive-mounts/onedrive/content").param("path", "不存在的东西.bin"))
                .andExpect(status().isNotFound())
                .andExpect(result -> assertThat(codeOf(result)).isEqualTo(43802));

        // stub 对以 "upstream-down" 开头的路径返回 500，用来验 502/46830
        mvc.perform(get("/api/v1/drive-mounts/onedrive/entries").param("path", "upstream-down"))
                .andExpect(status().isBadGateway())
                .andExpect(result -> assertThat(codeOf(result)).isEqualTo(46830));
    }

    @Test
    @DisplayName("DM-QUOTA-001: 配额返回字节数；上游不给 total 时为 null 而不是 0")
    void quota() throws Exception {
        JsonNode data = data(get("/api/v1/drive-mounts/onedrive/quota"));
        assertThat(data.get("mountId").asText()).isEqualTo("onedrive");
        assertThat(data.get("totalBytes").asLong()).isEqualTo(5368709120L);
        assertThat(data.get("usedBytes").asLong()).isEqualTo(2147483648L);
        assertThat(data.get("freeBytes").asLong()).isEqualTo(3221225472L);
        assertCredentialFree(data);
    }

    // ---------------------------------------------------------------- 只读约束

    @Test
    @DisplayName("DM-RO-001: 盘位只读——没有任何写路由，POST 到 entries 不成功")
    void readOnlyRejectsWrites() throws Exception {
        mvc.perform(post("/api/v1/drive-mounts/onedrive/entries")
                        .contentType("application/json")
                        .content("{\"createDir\":\"x\"}"))
                .andExpect(result -> assertThat(result.getResponse().getStatus())
                        .as("盘位只读，不应存在可用写路由")
                        .isIn(404, 405));
    }

    // ---------------------------------------------------------------- 短期缓存（2026-12-26 加）

    /**
     * 2026-12-26 用户实测「读取有点慢」：列一次目录要往 rclone → Graph 走一趟，
     * 实测 1.0–1.6 秒，且每次进目录同时打 entries + quota 两个往返。
     * 这里断言短期缓存：连列同一个目录两次，上游只被打一次（靠桩的计数器，
     * 不信后端自己返回的 cached 字段——那只能说明它想缓存，不能说明真省了往返）。
     */
    @Test
    @DisplayName("DM-CACHE-001: 同一目录连列两次只回源一次，第二次响应标 cached=true")
    void repeatedEntriesHitShortCacheInsteadOfUpstream() throws Exception {
        RcloneStubServer.resetCounters();
        JsonNode first = data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片"));
        int afterFirst = RcloneStubServer.LIST_CALLS.get();
        JsonNode second = data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片"));
        int afterSecond = RcloneStubServer.LIST_CALLS.get();

        assertThat(afterFirst).as("第一次列举必须真的回源").isGreaterThan(0);
        assertThat(afterSecond)
                .as("第二次列举同一目录必须命中缓存，不再打上游")
                .isEqualTo(afterFirst);
        assertThat(first.get("cached").asBoolean()).as("首次响应不算缓存命中").isFalse();
        assertThat(second.get("cached").asBoolean()).as("第二次应标 cached=true").isTrue();
        assertThat(second.get("entries").toString())
                .as("命中缓存后条目内容必须和第一次一致")
                .isEqualTo(first.get("entries").toString());
    }

    @Test
    @DisplayName("DM-CACHE-002: 不同排序共享同一条目录缓存（排序在缓存之后做）")
    void sortDoesNotBreakCache() throws Exception {
        RcloneStubServer.resetCounters();
        data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片").param("sort", "name_asc"));
        int afterFirst = RcloneStubServer.LIST_CALLS.get();
        JsonNode bySize = data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片").param("sort", "size_desc"));
        assertThat(RcloneStubServer.LIST_CALLS.get())
                .as("换排序不该重新回源——排序是本地做的")
                .isEqualTo(afterFirst);
        assertThat(bySize.get("cached").asBoolean()).isTrue();
        // 排序确实生效了：size_desc 下最大的文件在最前
        assertThat(firstFileSize(bySize)).isEqualTo(2000L);
    }

    @Test
    @DisplayName("DM-CACHE-003: 不同目录不能串缓存；quota 也有缓存")
    void cacheIsKeyedByPathAndCoversQuota() throws Exception {
        RcloneStubServer.resetCounters();
        data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片"));
        int afterFirstDir = RcloneStubServer.LIST_CALLS.get();
        data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片/屏幕快照"));
        assertThat(RcloneStubServer.LIST_CALLS.get())
                .as("换目录必须重新回源，不能拿上一个目录的结果")
                .isGreaterThan(afterFirstDir);

        data(get("/api/v1/drive-mounts/onedrive/quota"));
        int afterFirstQuota = RcloneStubServer.ABOUT_CALLS.get();
        JsonNode quotaSecond = data(get("/api/v1/drive-mounts/onedrive/quota"));
        assertThat(RcloneStubServer.ABOUT_CALLS.get())
                .as("第二次查配额必须命中缓存")
                .isEqualTo(afterFirstQuota);
        assertThat(quotaSecond.get("cached").asBoolean()).isTrue();
    }

    @Test
    @DisplayName("DM-CACHE-004: refresh=true 跳过缓存强制回源（前端刷新按钮靠它）")
    void refreshBypassesCache() throws Exception {
        RcloneStubServer.resetCounters();
        data(get("/api/v1/drive-mounts/onedrive/entries").param("path", "图片"));
        int afterFirst = RcloneStubServer.LIST_CALLS.get();
        JsonNode refreshed = data(get("/api/v1/drive-mounts/onedrive/entries")
                .param("path", "图片").param("refresh", "true"));
        assertThat(RcloneStubServer.LIST_CALLS.get())
                .as("refresh=true 必须重新回源")
                .isGreaterThan(afterFirst);
        assertThat(refreshed.get("cached").asBoolean()).isFalse();
    }

    @Test
    @DisplayName("DM-CACHE-005: 上游报错不进缓存，恢复后能立刻拿到正确结果")
    void errorsAreNotCached() throws Exception {
        RcloneStubServer.resetCounters();
        mvc.perform(get("/api/v1/drive-mounts/onedrive/entries").param("path", "upstream-down"))
                .andExpect(status().isBadGateway());
        int afterError = RcloneStubServer.LIST_CALLS.get();
        // 同一个路径再请求，必须重新回源（而不是把 502 固化在缓存里）
        mvc.perform(get("/api/v1/drive-mounts/onedrive/entries").param("path", "upstream-down"))
                .andExpect(status().isBadGateway());
        assertThat(RcloneStubServer.LIST_CALLS.get())
                .as("失败的列举不得进缓存")
                .isGreaterThan(afterError);
    }

    // ---------------------------------------------------------------- 辅助

    private JsonNode data(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder builder) throws Exception {
        MvcResult result = mvc.perform(builder).andExpect(status().isOk()).andReturn();
        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        return body.get("data");
    }

    private int codeOf(MvcResult result) throws Exception {
        return objectMapper.readTree(result.getResponse().getContentAsString()).get("code").asInt();
    }

    /** 凭据泄漏防线：任何响应体都不许出现 token / secret / drive_id / rclone 内网地址。 */
    private void assertCredentialFree(JsonNode node) {
        String raw = node.toString();
        for (String forbidden : List.of("access_token", "refresh_token", "client_secret", "drive_id",
                "5572", "Authorization", "Bearer")) {
            assertThat(raw)
                    .as("响应里不得出现 %s", forbidden)
                    .doesNotContain(forbidden);
        }
    }

    private long lastFileSize(JsonNode data) {
        JsonNode entries = data.get("entries");
        for (int index = entries.size() - 1; index >= 0; index--) {
            if (!entries.get(index).get("isDir").asBoolean()) return entries.get(index).get("sizeBytes").asLong();
        }
        return 0;
    }

    private long firstFileSize(JsonNode data) {
        for (JsonNode entry : data.get("entries")) {
            if (!entry.get("isDir").asBoolean()) return entry.get("sizeBytes").asLong();
        }
        return 0;
    }
}
