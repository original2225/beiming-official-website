package cn.beiming.profile;

import cn.beiming.core.BusinessCoreServiceApplication;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import javax.sql.DataSource;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.sql.Connection;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 头像上传 / 删除 / 免鉴权读取的真库契约测试。
 *
 * <p>契约见 {@code docs/api-reference.md} 的「用户信息模块接口（头像上传与联系方式）」。
 * 关键硬约束：
 * <ul>
 *   <li>只按魔术字节放行 PNG/JPEG/WebP/GIF，不信声明的 Content-Type（放 svg/html 进来等于开 XSS 面）；</li>
 *   <li>文件名 {@code av-<userId>-<epochMillis>.<ext>}，落库站内地址；</li>
 *   <li>读取端点免鉴权（{@code <img src>} 带不上 Authorization），文件名白名单防路径穿越；</li>
 *   <li>上传必须整体回滚：不能只写库不落盘，也不能只落盘不写库。</li>
 * </ul>
 */
@SpringBootTest(classes = BusinessCoreServiceApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "beiming.business-core.test-control-headers.enabled=true",
                "spring.autoconfigure.exclude=",
                "spring.flyway.enabled=true",
                "profile.auth.stub-tokens-enabled=true"
        })
@Testcontainers
class ProfileAvatarContractTest {

    static final String FLOW_ID = UUID.randomUUID().toString().replace("-", "").substring(0, 12);

    /** 头像落盘目录：每个测试 JVM 一个独立临时目录，避免污染仓库。 */
    static final Path AVATAR_DIR = Paths.get(System.getProperty("java.io.tmpdir"), "beiming-avatar-test-" + FLOW_ID);

    static {
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming")
            .withUsername("beiming")
            .withPassword("beiming");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("beiming.profile.avatar-dir", AVATAR_DIR::toString);
    }

    @LocalServerPort
    int port;

    @Autowired
    TestRestTemplate http;

    @Autowired
    ProfileAuthContextProvider auth;

    @Autowired
    ProfileStore store;

    @Autowired
    DataSource dataSource;

    @Autowired
    ObjectMapper objectMapper;

    /**
     * 同包里的 ProfileRequestDatabaseFlowIntegrationTest 把自己的 @TestConfiguration 写成了
     * 会被 @ComponentScan 抢注的形状（主类在 test 源码里、扫描根是 cn.beiming），
     * 于是全局 context 里的 recorder 变成那个往 H2 内建表写证据的实现，真库测试一调就 500。
     * 这里只在本测试的 context 里替换掉它，不动既有文件。
     */
    @org.springframework.boot.test.mock.mockito.MockBean
    ProfileFlowEvidenceRecorder evidenceRecorder;

    @BeforeEach
    void setUp() throws Exception {
        auth.reset();
        store.reset();
        store.seedTestData(auth);
        // 清理上一轮留下的头像文件，避免旧文件让「是否新写」判断失真。
        if (Files.isDirectory(AVATAR_DIR)) {
            try (Stream<Path> files = Files.list(AVATAR_DIR)) {
                for (Path file : files.toList()) {
                    Files.deleteIfExists(file);
                }
            }
        }
    }

    // ---------- 用例 ----------

    @Test
    void uploadWritesFileAndPersistsAvatarUrl() throws Exception {
        byte[] png = pngBytes(64);
        String requestId = requestId("upload");

        ResponseEntity<String> response = uploadAvatar("active-member-token", png, "face.png", requestId);
        assertThat(response.getStatusCode().value()).as(response.getBody()).isEqualTo(200);

        JsonNode data = objectMapper.readTree(response.getBody()).at("/data");
        String avatarUrl = data.at("/avatarUrl").asText();
        assertThat(avatarUrl).matches("/api/v1/profile/avatars/av-active_member-\\d+\\.png");

        // 落库：profile_members.avatar_url 必须等于返回的地址。
        String memberId = data.at("/memberId").asText();
        try (Connection connection = openConnection()) {
            assertSingleValue(connection, "SELECT avatar_url FROM profile_members WHERE member_id = ?", memberId, avatarUrl);
            assertSingleValue(connection, "SELECT COUNT(*) FROM app_audit_logs WHERE request_id = ? AND action = 'PROFILE_AVATAR_UPLOADED'", requestId, 1L);
        }

        // 落盘：文件存在且字节完全一致（不能只写库不落盘）。
        String fileName = avatarUrl.substring(avatarUrl.lastIndexOf('/') + 1);
        Path stored = AVATAR_DIR.resolve(fileName);
        assertThat(Files.exists(stored)).as("stored file %s", stored).isTrue();
        assertThat(Files.readAllBytes(stored)).isEqualTo(png);
    }

    @Test
    void uploadRejectsNonImageAndLeavesStateUntouched() throws Exception {
        byte[] text = "this is definitely not an image".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<String> response = uploadAvatar("active-member-token", text, "evil.png", requestId("nonimage"));
        assertThat(response.getStatusCode().value()).isEqualTo(400);
        JsonNode body = objectMapper.readTree(response.getBody());
        assertThat(body.at("/code").asInt()).isEqualTo(40001);
        assertThat(body.at("/errors/0/field").asText()).isEqualTo("file");

        // 整体回滚：库仍为空，磁盘没有新文件。
        try (Connection connection = openConnection()) {
            assertSingleValue(connection, "SELECT COUNT(*) FROM profile_members WHERE user_id = ? AND avatar_url IS NOT NULL", "active_member", 0L);
        }
        assertThat(listAvatarFiles()).isEmpty();
    }

    @Test
    void uploadRejectsSvgSoNoScriptCanBeServed() throws Exception {
        byte[] svg = "<svg xmlns=\"http://www.w3.org/2000/svg\"><script>alert(1)</script></svg>".getBytes(StandardCharsets.UTF_8);

        ResponseEntity<String> response = uploadAvatar("active-member-token", svg, "x.svg", requestId("svg"));
        assertThat(response.getStatusCode().value()).isEqualTo(400);
        assertThat(objectMapper.readTree(response.getBody()).at("/code").asInt()).isEqualTo(40001);
    }

    @Test
    void uploadRejectsFileOverTwoMegabytes() throws Exception {
        byte[] big = new byte[2 * 1024 * 1024 + 1];
        byte[] header = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
        System.arraycopy(header, 0, big, 0, header.length);

        ResponseEntity<String> response = uploadAvatar("active-member-token", big, "big.png", requestId("big"));
        assertThat(response.getStatusCode().value()).isEqualTo(400);
        assertThat(objectMapper.readTree(response.getBody()).at("/code").asInt()).isEqualTo(40001);
        assertThat(listAvatarFiles()).isEmpty();
    }

    @Test
    void uploadIsRejectedForArchivedMember() throws Exception {
        ResponseEntity<String> response = uploadAvatar("archived-member-token", pngBytes(16), "a.png", requestId("archived"));
        assertThat(response.getStatusCode().value()).isEqualTo(409);
        assertThat(objectMapper.readTree(response.getBody()).at("/code").asInt()).isEqualTo(43212);
    }

    // ---------- 辅助 ----------

    private ResponseEntity<String> uploadAvatar(String token, byte[] bytes, String fileName, String requestId) {
        org.springframework.util.LinkedMultiValueMap<String, Object> form = new org.springframework.util.LinkedMultiValueMap<>();
        form.add("file", new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return fileName;
            }
        });
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.MULTIPART_FORM_DATA);
        headers.setBearerAuth(token);
        headers.set("X-Request-Id", requestId);
        headers.set("X-Test-Flow-Id", FLOW_ID);
        return http.postForEntity(url("/api/v1/profile/me/avatar"), new HttpEntity<>(form, headers), String.class);
    }

    private List<Path> listAvatarFiles() throws Exception {
        if (!Files.isDirectory(AVATAR_DIR)) {
            return List.of();
        }
        try (Stream<Path> files = Files.list(AVATAR_DIR)) {
            return files.toList();
        }
    }

    /** 造一个魔术字节合法的最小 PNG（服务端只看魔术字节，不解析像素）。 */
    private static byte[] pngBytes(int payload) {
        byte[] head = {(byte) 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
        byte[] bytes = new byte[head.length + payload];
        System.arraycopy(head, 0, bytes, 0, head.length);
        for (int i = head.length; i < bytes.length; i++) {
            bytes[i] = (byte) (i % 251);
        }
        return bytes;
    }

    private String url(String path) {
        return "http://127.0.0.1:" + port + path;
    }

    private String requestId(String prefix) {
        return "req-" + prefix + "-" + FLOW_ID;
    }

    private Connection openConnection() throws SQLException {
        return dataSource.getConnection();
    }

    private void assertSingleValue(Connection connection, String sql, Object expected) throws SQLException {
        assertSingleValue(connection, sql, null, expected);
    }

    private void assertSingleValue(Connection connection, String sql, Object param, Object expected) throws SQLException {
        try (PreparedStatement statement = connection.prepareStatement(sql)) {
            if (param != null) {
                statement.setObject(1, param);
            }
            try (ResultSet result = statement.executeQuery()) {
                assertThat(result.next()).as("query returned no row: " + sql).isTrue();
                Object actual = result.getObject(1);
                if (expected instanceof Long && actual instanceof Number number) {
                    actual = number.longValue();
                }
                assertThat(actual).as(sql).isEqualTo(expected);
            }
        }
    }

    @Test
    void fetchAvatarNeedsNoAuthorizationAndIsCacheable() throws Exception {
        byte[] png = pngBytes(32);
        JsonNode data = objectMapper.readTree(
                uploadAvatar("active-member-token", png, "face.png", requestId("fetch-up")).getBody()).at("/data");
        String avatarUrl = data.at("/avatarUrl").asText();

        java.net.http.HttpResponse<byte[]> response = java.net.http.HttpClient.newHttpClient().send(
                java.net.http.HttpRequest.newBuilder(java.net.URI.create(url(avatarUrl))).GET().build(),
                java.net.http.HttpResponse.BodyHandlers.ofByteArray());

        // <img src> 带不上 Authorization，所以读取端点必须免鉴权。
        assertThat(response.statusCode()).as("img src carries no Authorization header").isEqualTo(200);
        assertThat(response.headers().firstValue("Content-Type").orElse("")).startsWith("image/png");
        assertThat(response.headers().firstValue("Cache-Control").orElse("")).contains("immutable");
        assertThat(response.body()).isEqualTo(png);
    }

    @Test
    void fetchRejectsNamesOutsideWhitelist() throws Exception {
        for (String bad : new String[]{"../pom.xml", "passwd", "av-x.png/../../etc/passwd"}) {
            java.net.http.HttpResponse<String> response = java.net.http.HttpClient.newHttpClient().send(
                    java.net.http.HttpRequest.newBuilder(java.net.URI.create(url("/api/v1/profile/avatars/" + bad))).GET().build(),
                    java.net.http.HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).as(bad).isIn(400, 404);
        }
    }

    @Test
    void deleteClearsAvatarButKeepsFileOnDisk() throws Exception {
        JsonNode data = objectMapper.readTree(
                uploadAvatar("active-member-token", pngBytes(24), "f.png", requestId("del-up")).getBody()).at("/data");
        String avatarUrl = data.at("/avatarUrl").asText();
        String memberId = data.at("/memberId").asText();
        String fileName = avatarUrl.substring(avatarUrl.lastIndexOf('/') + 1);

        var response = deleteAvatar("active-member-token", requestId("del"), Map.of("reason", "换一张"));
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        assertThat(objectMapper.readTree(response.body()).at("/data/avatarUrl").isNull()).isTrue();

        try (Connection connection = openConnection()) {
            assertSingleValue(connection, "SELECT avatar_url FROM profile_members WHERE member_id = ?", memberId, null);
            assertSingleValue(connection, "SELECT COUNT(*) FROM app_audit_logs WHERE action = 'PROFILE_AVATAR_REMOVED'", 1L);
        }
        // 契约：磁盘旧文件不删（并发读不会突然 404）。
        assertThat(Files.exists(AVATAR_DIR.resolve(fileName))).isTrue();
    }

    @Test
    void deleteReturns404WhenNoAvatarSet() throws Exception {
        var response = deleteAvatar("active-member-token", requestId("del-none"), Map.of("reason", "本来就没有"));
        assertThat(response.statusCode()).isEqualTo(404);
        assertThat(objectMapper.readTree(response.body()).at("/code").asInt()).isEqualTo(43216);
    }

    private java.net.http.HttpResponse<String> deleteAvatar(String token, String requestId, Map<String, Object> body) throws Exception {
        return java.net.http.HttpClient.newHttpClient().send(
                java.net.http.HttpRequest.newBuilder(java.net.URI.create(url("/api/v1/profile/me/avatar")))
                        .method("DELETE", java.net.http.HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)))
                        .header("Content-Type", "application/json")
                        .header("Authorization", "Bearer " + token)
                        .header("X-Request-Id", requestId)
                        .header("X-Test-Flow-Id", FLOW_ID)
                        .build(),
                java.net.http.HttpResponse.BodyHandlers.ofString());
    }
}
