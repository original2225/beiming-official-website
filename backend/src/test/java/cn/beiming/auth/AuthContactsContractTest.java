package cn.beiming.auth;

import cn.beiming.core.BusinessCoreServiceApplication;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 用户信息 · QQ 号与 QQ 邮箱绑定（auth 模块新增能力）的契约测试。
 *
 * <p>契约见 docs/api-reference.md「用户信息模块接口（头像上传与联系方式）」第二节。
 *
 * <p>本类刻意**不**断言 HTTP 响应作为持久化证据：按 API 文档第三节要求，
 * 联系方式必须直接查 auth_users 的列，并模拟一次重启（清内存索引 → 走启动读回路径），
 * 否则「写了库但读不回来」这类已复发六次的假持久化会被内存响应模型掩盖。
 */
@SpringBootTest(
        classes = BusinessCoreServiceApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "beiming.business-core.test-control-headers.enabled=true",
                "spring.autoconfigure.exclude=",
                "spring.flyway.enabled=true"
        }
)
@Testcontainers
class AuthContactsContractTest {
    private static final String FLOW_ID = "auth-contacts-" + UUID.randomUUID();

    static {
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming_auth_contacts")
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
    TestRestTemplate http;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    AuthStore store;

    @BeforeEach
    void setUp() {
        store.reset();
        store.seedOwner("owner", "Password12345");
        store.seedInvitation("PLAYER-CODE-1", "PLAYER", java.util.Set.of("USER"), java.util.Set.of(), 10, null, "owner");
    }

    // ---------- 成功路径 ----------

    @Test
    void updateContactsPersistsQqAndEmailToDatabase() throws Exception {
        String requestId = "req-contacts-" + FLOW_ID;
        String token = registerAndLogin("contacts_user", "Contacts User");

        JsonNode body = patchMe("/api/v1/auth/me/contacts", token, requestId, Map.of(
                "qqNumber", "123456789",
                "email", "123456789@qq.com",
                "reason", "补全联系方式"
        ), 200);
        assertThat(body.at("/code").asInt()).isZero();
        assertThat(body.at("/data/qqNumber").asText()).isEqualTo("123456789");
        assertThat(body.at("/data/email").asText()).isEqualTo("123456789@qq.com");
        // 硬约束：没有发信/验证通道，任何情况下都不得把验证状态说成 true
        assertThat(body.at("/data/qqVerified").asBoolean()).isFalse();
        assertThat(body.at("/data/emailVerified").asBoolean()).isFalse();

        try (Connection connection = openConnection()) {
            assertSingleValue(connection,
                    "SELECT qq_number FROM auth_users WHERE username = ?", "contacts_user", "123456789");
            assertSingleValue(connection,
                    "SELECT email FROM auth_users WHERE username = ?", "contacts_user", "123456789@qq.com");
            assertSingleValue(connection,
                    "SELECT qq_verified FROM auth_users WHERE username = ?", "contacts_user", false);
            assertSingleValue(connection,
                    "SELECT email_verified FROM auth_users WHERE username = ?", "contacts_user", false);
        }
        // auth 模块的审计只落内存列表（与 changePassword 同规格），不写 app_audit_logs。
        assertThat(store.auditCountForTests("AUTH_CONTACTS_UPDATED")).isEqualTo(1L);
        System.out.println("SQL evidence: auth_users.qq_number/email/qq_verified/email_verified written, audit AUTH_CONTACTS_UPDATED recorded.");
    }

    @Test
    void contactsSurviveReloadThroughPersistencePath() throws Exception {
        String token = registerAndLogin("reload_user", "Reload User");
        patchMe("/api/v1/auth/me/contacts", token, "req-reload-" + FLOW_ID, Map.of(
                "qqNumber", "987654321",
                "email", "987654321@qq.com",
                "reason", "补全联系方式"
        ), 200);

        // 模拟重启：只清内存索引，不动库；然后走启动读回路径。
        // 不能用 store.reset()——它会把库一起 truncate，重启语义立刻不成立。
        store.clearUserIndexesForReloadTest();
        store.seedLocalDevDataIfEmpty();

        // 断言看内存态，不走 HTTP（HTTP 会被内存响应模型冒充成持久化）
        UserAccount reloaded = store.userByUsernameForTests("reload_user");
        assertThat(reloaded).isNotNull();
        assertThat(reloaded.qqNumber).isEqualTo("987654321");
        assertThat(reloaded.email).isEqualTo("987654321@qq.com");
        assertThat(reloaded.qqVerified).isFalse();
        assertThat(reloaded.emailVerified).isFalse();
        System.out.println("Reload evidence: contacts read back from auth_users into memory after index clear.");
    }

    @Test
    void partialUpdateLeavesUntouchedFieldAlone() throws Exception {
        String token = registerAndLogin("partial_user", "Partial User");
        patchMe("/api/v1/auth/me/contacts", token, "req-partial-1-" + FLOW_ID, Map.of(
                "qqNumber", "111222333",
                "email", "111222333@qq.com",
                "reason", "先填全套"
        ), 200);

        // 只改 QQ 号：邮箱不动
        JsonNode body = patchMe("/api/v1/auth/me/contacts", token, "req-partial-2-" + FLOW_ID,
                Map.of("qqNumber", "444555666", "reason", "换 QQ 号"), 200);
        assertThat(body.at("/data/qqNumber").asText()).isEqualTo("444555666");
        assertThat(body.at("/data/email").asText()).isEqualTo("111222333@qq.com");
        System.out.println("Partial-update evidence: omitted email field unchanged.");
    }

    // ---------- 字段校验 ----------

    @Test
    void rejectsMalformedQqNumber() throws Exception {
        String token = registerAndLogin("badqq_user", "Bad QQ");
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-badqq-" + FLOW_ID,
                Map.of("qqNumber", "12ab", "reason", "坏号")), 400, 40001);
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-badqq2-" + FLOW_ID,
                Map.of("qqNumber", "1234", "reason", "太短")), 400, 40001);
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-badqq3-" + FLOW_ID,
                Map.of("qqNumber", "1234567890123", "reason", "太长")), 400, 40001);
    }

    @Test
    void rejectsNonQqEmail() throws Exception {
        String token = registerAndLogin("bademail_user", "Bad Email");
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-bademail-" + FLOW_ID,
                Map.of("email", "someone@163.com", "reason", "非 QQ 邮箱")), 400, 40001);
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-bademail2-" + FLOW_ID,
                Map.of("email", "abc@qq.com", "reason", "前缀不是数字")), 400, 40001);
    }

    @Test
    void rejectsEmptyBody() throws Exception {
        String token = registerAndLogin("emptybody_user", "Empty Body");
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-empty-" + FLOW_ID,
                Map.of("reason", "什么都没填")), 400, 40001);
    }

    // ---------- 冲突 ----------

    @Test
    void rejectsQqAndEmailMismatch() throws Exception {
        String token = registerAndLogin("mismatch_user", "Mismatch");
        assertError(patchMeRaw("/api/v1/auth/me/contacts", token, "req-mismatch-" + FLOW_ID, Map.of(
                "qqNumber", "111111111",
                "email", "222222222@qq.com",
                "reason", "不一致"
        )), 409, 43117);
    }

    @Test
    void rejectsEmailTakenByAnotherAccount() throws Exception {
        String firstToken = registerAndLogin("owner_email_a", "Alpha");
        patchMe("/api/v1/auth/me/contacts", firstToken, "req-taken-a-" + FLOW_ID,
                Map.of("email", "555666777@qq.com", "reason", "占用") , 200);

        String secondToken = registerAndLogin("owner_email_b", "Bravo");
        assertError(patchMeRaw("/api/v1/auth/me/contacts", secondToken, "req-taken-b-" + FLOW_ID,
                Map.of("email", "555666777@qq.com", "reason", "抢注")), 409, 43118);
    }

    @Test
    void rejectsQqNumberTakenByAnotherAccount() throws Exception {
        String firstToken = registerAndLogin("owner_qq_a", "Alpha");
        patchMe("/api/v1/auth/me/contacts", firstToken, "req-qtaken-a-" + FLOW_ID,
                Map.of("qqNumber", "777888999", "reason", "占用"), 200);

        String secondToken = registerAndLogin("owner_qq_b", "Bravo");
        assertError(patchMeRaw("/api/v1/auth/me/contacts", secondToken, "req-qtaken-b-" + FLOW_ID,
                Map.of("qqNumber", "777888999", "reason", "抢注")), 409, 43119);
    }

    // ---------- 清除 ----------

    @Test
    void clearQqLeavesEmailIntact() throws Exception {
        String token = registerAndLogin("clear_qq_user", "Clear QQ");
        patchMe("/api/v1/auth/me/contacts", token, "req-clearq-1-" + FLOW_ID, Map.of(
                "qqNumber", "123321123",
                "email", "123321123@qq.com",
                "reason", "填"
        ), 200);

        // 用 DELETE 清 QQ
        JsonNode deleted = deleteContacts(token, "req-clearq-3-" + FLOW_ID, Map.of("resetting", "qq", "reason", "不需要了"), 200);
        assertThat(deleted.at("/data/qqNumber").isNull()).isTrue();
        assertThat(deleted.at("/data/email").asText()).isEqualTo("123321123@qq.com");

        try (Connection connection = openConnection()) {
            assertSingleValue(connection, "SELECT qq_number FROM auth_users WHERE username = ?", "clear_qq_user", null);
            assertSingleValue(connection, "SELECT email FROM auth_users WHERE username = ?", "clear_qq_user", "123321123@qq.com");
        }
    }

    @Test
    void clearUnsetContactReturns43120() throws Exception {
        String token = registerAndLogin("clear_unset_user", "Clear Unset");
        assertError(deleteContactsRaw(token, "req-clearunset-" + FLOW_ID,
                Map.of("resetting", "qq", "reason", "本来就没有")), 404, 43120);
    }

    @Test
    void rejectsInvalidResettingValue() throws Exception {
        String token = registerAndLogin("badreset_user", "Bad Reset");
        assertError(deleteContactsRaw(token, "req-badreset-" + FLOW_ID,
                Map.of("resetting", "phone", "reason", "非法取值")), 400, 40001);
        assertError(deleteContactsRaw(token, "req-badreset2-" + FLOW_ID,
                Map.of("reason", "缺 resetting")), 400, 40001);
    }

    // ---------- 认证 ----------

    @Test
    void requiresAuthentication() throws Exception {
        Resp response = sendResp("PATCH", "/api/v1/auth/me/contacts", null, "req-noauth-" + FLOW_ID,
                Map.of("qqNumber", "123456789", "reason", "x"), null);
        assertThat(response.status()).isEqualTo(401);
        assertThat(response.json().at("/code").asInt()).isEqualTo(41000);
    }

    // ---------- 辅助 ----------

    private record Resp(int status, JsonNode json) {
    }

    private int registerSeq = 0;

    /**
     * 直接用 java.net.http 发请求。
     *
     * <p>不能用 TestRestTemplate：它的 JDK 传输层（HttpURLConnection）不支持 PATCH，
     * 会抛 {@code Invalid HTTP method: PATCH}，把被测行为完全盖住。
     */
    private Resp sendResp(String method, String path, String token, String requestId,
                          Map<String, Object> body, String forwardedFor) throws Exception {
        var publisher = body == null
                ? java.net.http.HttpRequest.BodyPublishers.noBody()
                : java.net.http.HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body));
        var builder = java.net.http.HttpRequest.newBuilder(java.net.URI.create("http://127.0.0.1:" + port + path))
                .method(method, publisher)
                .header("Content-Type", "application/json")
                .header("X-Test-Flow-Id", FLOW_ID);
        if (token != null) {
            builder.header("Authorization", "Bearer " + token);
        }
        if (requestId != null) {
            builder.header("X-Request-Id", requestId);
        }
        if (forwardedFor != null) {
            builder.header("X-Forwarded-For", forwardedFor);
        }
        var response = java.net.http.HttpClient.newHttpClient()
                .send(builder.build(), java.net.http.HttpResponse.BodyHandlers.ofString());
        String text = response.body();
        JsonNode json = text == null || text.isBlank() ? objectMapper.createObjectNode() : objectMapper.readTree(text);
        return new Resp(response.statusCode(), json);
    }

    private String registerAndLogin(String username, String displayName) throws Exception {
        // 注册限流按 IP 计 5 次/10 分钟；同一测试类十几次注册必然打满。
        // 每次注册用一个独立 X-Forwarded-For（clientIp 优先读它）绕开限流桶。
        String fakeIp = "10.7." + (registerSeq / 250) + "." + (registerSeq++ % 250 + 1);
        // 注册从 2026-12-01 起强制绑邮箱：测试环境没有发信通道，先把码塞进内存表再走正常流程。
        String email = "1" + Math.abs((long) (username + "|" + displayName).hashCode()) % 1_000_000_000L + "@qq.com";
        store.seedEmailCodeForTests(email, "123456");
        JsonNode registered = sendResp("POST", "/api/v1/auth/register", null, "req-reg-" + username + "-" + FLOW_ID,
                Map.of(
                        "invitationCode", "PLAYER-CODE-1",
                        "username", username,
                        "password", "Password12345",
                        "displayName", displayName,
                        "email", email,
                        "emailCode", "123456"
                ), fakeIp).json();
        assertThat(registered.at("/code").asInt()).as("register " + username).isZero();

        JsonNode loggedIn = sendResp("POST", "/api/v1/auth/login", null, "req-login-" + username + "-" + FLOW_ID,
                Map.of("username", username, "password", "Password12345"), fakeIp).json();
        return loggedIn.at("/data/accessToken").asText();
    }

    private Resp patchMeRaw(String path, String token, String requestId, Map<String, Object> body) throws Exception {
        return sendResp("PATCH", path, token, requestId, new HashMap<>(body), null);
    }

    private JsonNode patchMe(String path, String token, String requestId, Map<String, Object> body, int expectedStatus) throws Exception {
        Resp response = patchMeRaw(path, token, requestId, body);
        assertThat(response.status()).isEqualTo(expectedStatus);
        return response.json();
    }

    private Resp deleteContactsRaw(String token, String requestId, Map<String, Object> body) throws Exception {
        return sendResp("DELETE", "/api/v1/auth/me/contacts", token, requestId, new HashMap<>(body), null);
    }

    private JsonNode deleteContacts(String token, String requestId, Map<String, Object> body, int expectedStatus) throws Exception {
        Resp response = deleteContactsRaw(token, requestId, body);
        assertThat(response.status()).isEqualTo(expectedStatus);
        return response.json();
    }

    private void assertError(Resp response, int httpStatus, int code) {
        assertThat(response.status()).isEqualTo(httpStatus);
        assertThat(response.json().at("/code").asInt()).isEqualTo(code);
    }

    private Connection openConnection() throws SQLException {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }

    private void assertSingleValue(Connection connection, String sql, Object expected) throws SQLException {
        assertSingleValue(connection, sql, null, expected);
    }

    private void assertSingleValue(Connection connection, String sql, Object param, Object expected) throws SQLException {
        try (var statement = connection.prepareStatement(sql)) {
            if (param != null) {
                statement.setObject(1, param);
            }
            try (ResultSet resultSet = statement.executeQuery()) {
                assertThat(resultSet.next()).isTrue();
                assertThat(resultSet.getObject(1)).isEqualTo(expected);
            }
        }
    }
}