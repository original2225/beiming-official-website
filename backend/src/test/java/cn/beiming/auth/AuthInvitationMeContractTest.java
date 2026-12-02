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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 邀请码用户侧两条接口的契约测试：
 * {@code GET /api/v1/auth/me/invitations}、{@code GET /api/v1/auth/me/invitations/{id}/usage-records}。
 *
 * <p>为什么要单独测「别人的码」：这两条的归属校验和 admin 接口口径不同——admin 允许 OWNER
 * 看全部，用户侧必须只看自己。把 admin 的 42001 逻辑顺手复用到用户侧，就会出现
 * 「任何 admin 都能在 /me 下读别人的码记录」，属于越权。
 *
 * <p>使用记录还要求「被邀请人的 publicId」。注册那一刻只写了 user_id，
 * 所以这里走真实注册流程，断言返回值与 {@code auth_users.public_id} 一致，而不是自造数据。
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
class AuthInvitationMeContractTest {
    private static final String PASSWORD = "Password12345";

    static {
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming_invitation_me")
            .withUsername("beiming")
            .withPassword("beiming");

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.flyway.enabled", () -> "true");
    }

    @LocalServerPort
    int port;

    @Autowired
    TestRestTemplate http;

    @Autowired
    ObjectMapper mapper;

    @Autowired
    AuthStore store;

    @BeforeEach
    void setUp() {
        store.reset();
        // 发码人用 ADMIN：创建 PLAYER 码只需要 admin 权限，不需要 OWNER。
        store.seedUser("inviter", PASSWORD, Set.of("ADMIN"), Set.of(), "ACTIVE");
        // 旁人用普通 USER：能登录，但没发过码，用来验证越权读取被拒。
        store.seedUser("outsider", PASSWORD, Set.of("USER"), Set.of(), "ACTIVE");
    }

    // ---------- 未登录 ----------

    @Test
    void rejectsAnonymousOnBothEndpoints() throws Exception {
        ResponseEntity<String> list = get("/api/v1/auth/me/invitations", null);
        assertThat(list.getStatusCode().value()).isEqualTo(401);
        assertThat(mapper.readTree(list.getBody()).path("code").asInt()).isEqualTo(41000);

        ResponseEntity<String> records = get("/api/v1/auth/me/invitations/inv_missing/usage-records", null);
        assertThat(records.getStatusCode().value()).isEqualTo(401);
        assertThat(mapper.readTree(records.getBody()).path("code").asInt()).isEqualTo(41000);
    }

    // ---------- 空列表 ----------

    @Test
    void returnsEmptyArrayRatherThanErrorForUserWithoutCodes() throws Exception {
        String token = login("outsider");

        ResponseEntity<String> response = get("/api/v1/auth/me/invitations", token);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        JsonNode data = mapper.readTree(response.getBody()).path("data");
        assertThat(data.path("items").isArray()).isTrue();
        assertThat(data.path("items")).isEmpty();
        assertThat(data.path("total").asInt()).isZero();
    }

    // ---------- 本人列表 ----------

    @Test
    void inviterSeesOnlyOwnCodesWithPlainCodeAndRemainingQuota() throws Exception {
        String token = login("inviter");
        JsonNode first = createInvitation(token, 3);
        JsonNode second = createInvitation(token, 1);

        ResponseEntity<String> response = get("/api/v1/auth/me/invitations", token);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        JsonNode data = mapper.readTree(response.getBody()).path("data");
        JsonNode items = data.path("items");
        assertThat(items).hasSize(2);
        assertThat(data.path("total").asInt()).isEqualTo(2);

        // 明文码必须和创建时返回的 rawCode 一致：用户要拿它去转发，只给前缀没意义。
        List<String> codes = List.of(items.get(0).path("code").asText(), items.get(1).path("code").asText());
        assertThat(codes).containsExactlyInAnyOrder(
                first.path("rawCode").asText(), second.path("rawCode").asText());

        JsonNode threeUses = items.get(0).path("maxUses").asInt() == 3 ? items.get(0) : items.get(1);
        assertThat(threeUses.path("id").asText()).startsWith("inv_");
        assertThat(threeUses.path("status").asText()).isEqualTo("ACTIVE");
        assertThat(threeUses.path("usedCount").asInt()).isZero();
        assertThat(threeUses.path("remainingUses").asInt()).isEqualTo(3);
        assertThat(threeUses.path("createdAt").asText()).isNotBlank();
        assertThat(threeUses.path("usedBy").isArray()).isTrue();
        assertThat(threeUses.path("usedBy")).isEmpty();
    }

    // ---------- 越权 ----------

    @Test
    void otherUsersCodeReturnsNotFoundAndIsAbsentFromTheirList() throws Exception {
        String inviterToken = login("inviter");
        String invitationId = createInvitation(inviterToken, 2).path("invitation").path("id").asText();
        String outsiderToken = login("outsider");

        ResponseEntity<String> records = get(
                "/api/v1/auth/me/invitations/" + invitationId + "/usage-records", outsiderToken);
        // 归属不符与「码不存在」同回 404：分开回会让任何人按 id 试探别人有没有发过码。
        assertThat(records.getStatusCode().value()).isEqualTo(404);
        assertThat(mapper.readTree(records.getBody()).path("code").asInt()).isEqualTo(43101);

        ResponseEntity<String> list = get("/api/v1/auth/me/invitations", outsiderToken);
        assertThat(list.getStatusCode().value()).isEqualTo(200);
        JsonNode items = mapper.readTree(list.getBody()).path("data").path("items");
        assertThat(items).isEmpty();
    }

    @Test
    void unknownCodeIdReturnsNotFound() throws Exception {
        String token = login("inviter");
        ResponseEntity<String> response = get(
                "/api/v1/auth/me/invitations/inv_does_not_exist/usage-records", token);
        assertThat(response.getStatusCode().value()).isEqualTo(404);
        assertThat(mapper.readTree(response.getBody()).path("code").asInt()).isEqualTo(43101);
    }

    // ---------- 使用记录 ----------

    @Test
    void usageRecordsCarryInviteePublicIdRegisteredAtAndStatus() throws Exception {
        String inviterToken = login("inviter");
        JsonNode created = createInvitation(inviterToken, 1);
        String invitationId = created.path("invitation").path("id").asText();
        String rawCode = created.path("rawCode").asText();

        JsonNode registered = register(rawCode, "invitee1", "Invitee One");
        String inviteePublicId = registered.path("user").path("publicId").asText();
        assertThat(inviteePublicId).matches("^[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]-\\d{4}$");

        ResponseEntity<String> response = get(
                "/api/v1/auth/me/invitations/" + invitationId + "/usage-records", inviterToken);
        assertThat(response.getStatusCode().value()).isEqualTo(200);
        JsonNode data = mapper.readTree(response.getBody()).path("data");
        assertThat(data.path("items")).hasSize(1);
        assertThat(data.path("total").asInt()).isEqualTo(1);

        JsonNode record = data.path("items").get(0);
        assertThat(record.path("publicId").asText()).isEqualTo(inviteePublicId);
        assertThat(record.path("registeredAt").asText()).isNotBlank();
        assertThat(record.path("status").asText()).isEqualTo(registered.path("user").path("status").asText());

        // 列表里的「被谁用了」与明细必须一致，否则前端两处显示会打架。
        JsonNode list = mapper.readTree(get("/api/v1/auth/me/invitations", inviterToken).getBody())
                .path("data").path("items").get(0);
        assertThat(list.path("usedCount").asInt()).isEqualTo(1);
        assertThat(list.path("remainingUses").asInt()).isZero();
        assertThat(list.path("usedBy")).hasSize(1);
        assertThat(list.path("usedBy").get(0).path("publicId").asText()).isEqualTo(inviteePublicId);
    }

    // ---------- 辅助 ----------

    private String login(String username) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("username", username);
        body.put("password", PASSWORD);
        ResponseEntity<String> response = http.exchange(url("/api/v1/auth/login"), HttpMethod.POST,
                new HttpEntity<>(body, headers), String.class);
        assertThat(response.getStatusCode().is2xxSuccessful())
                .as("login body: %s", response.getBody()).isTrue();
        return mapper.readTree(response.getBody()).path("data").path("accessToken").asText();
    }

    private JsonNode createInvitation(String token, int maxUses) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.setBearerAuth(token);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("type", "PLAYER");
        body.put("boundRoles", List.of("USER"));
        body.put("boundPermissions", List.of());
        body.put("maxUses", maxUses);
        body.put("reason", "契约测试发码");
        ResponseEntity<String> response = http.exchange(url("/api/v1/auth/admin/invitations"), HttpMethod.POST,
                new HttpEntity<>(body, headers), String.class);
        assertThat(response.getStatusCode().value()).as("create body: %s", response.getBody()).isEqualTo(201);
        return mapper.readTree(response.getBody()).path("data");
    }

    /** 走真实注册：使用记录由 register 落库，不是测试自己插的行。 */
    private JsonNode register(String invitationCode, String username, String displayName) throws Exception {
        String email = "1578" + Math.abs(username.hashCode() % 100000) + "@qq.com";
        store.seedEmailCodeForTests(email, "123456");

        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        // 注册限流按 IP 计 5 次/10 分钟；测试类里全部来自 127.0.0.1，给每次注册一个独立来源。
        headers.set("X-Forwarded-For", "10.9." + (Math.abs(UUID.randomUUID().hashCode()) % 250) + "." +
                (Math.abs(UUID.randomUUID().hashCode()) % 250 + 1));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("invitationCode", invitationCode);
        body.put("username", username);
        body.put("password", PASSWORD);
        body.put("displayName", displayName);
        body.put("email", email);
        body.put("emailCode", "123456");
        ResponseEntity<String> response = http.exchange(url("/api/v1/auth/register"), HttpMethod.POST,
                new HttpEntity<>(body, headers), String.class);
        assertThat(response.getStatusCode().value()).as("register body: %s", response.getBody()).isEqualTo(201);
        return mapper.readTree(response.getBody()).path("data");
    }

    private ResponseEntity<String> get(String path, String token) {
        HttpHeaders headers = new HttpHeaders();
        if (token != null) {
            headers.setBearerAuth(token);
        }
        return http.exchange(url(path), HttpMethod.GET, new HttpEntity<>(headers), String.class);
    }

    private String url(String path) {
        return "http://127.0.0.1:" + port + path;
    }
}
