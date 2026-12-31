package cn.beiming.unifiedbackend;

import cn.beiming.core.TrustedGatewayContext;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.time.Instant;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 统一后端入口的网关上下文头必须验签（2026-12-31 安全整改）。
 *
 * <p>修复前实测：不带 Authorization，只发 {@code X-Gateway-Internal-Request-Id} +
 * {@code X-Beiming-Actor-UserId: fake-owner} + {@code X-Beiming-Actor-Roles: OWNER}，
 * {@code /api/v1/admin/overview} 返回 200 —— 任何人都能伪造 OWNER。
 *
 * <p>契约：伪造的（缺签名 / 签名不符 / 时间戳过期的）上下文头在入口被剥离，下游模块
 * 按「没有可信上下文」处理，只能回落真实会话；无会话就是 401。真正带签名的网关请求
 * 照旧通过。
 */
@SpringBootTest(classes = UnifiedBackendServiceApplication.class)
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.AFTER_CLASS)
class UnifiedBackendGatewayContextGuardTest {

    /** 未指定 profile 时 application.yml 的默认值，与网关发送端同一把钥匙。 */
    private static final String SIGNING_SECRET = "local-test-gateway-signing-secret";
    private static final String PASSWORD = "Password12345";

    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper json;

    @Test
    @DisplayName("GATEWAY-GUARD-001 伪造 X-Beiming-Actor-Roles=OWNER 的头被剥离，无会话 → 401，不是 200")
    void forgedGatewayHeadersAreStripped() throws Exception {
        MvcResult result = mvc.perform(get("/api/v1/admin/overview")
                        .header("X-Gateway-Internal-Request-Id", "forged-1")
                        .header("X-Beiming-Actor-User-Id", "fake-owner")
                        .header("X-Beiming-Actor-Roles", "OWNER")
                        .accept(MediaType.APPLICATION_JSON))
                .andReturn();
        assertThat(result.getResponse().getStatus()).isEqualTo(401);
        JsonNode body = json.readTree(result.getResponse().getContentAsString());
        assertThat(body.at("/code").asInt()).isEqualTo(41000);
    }

    @Test
    @DisplayName("GATEWAY-GUARD-002 缺签名的伪造头同样被剥离；带真实 ADMIN 会话仍 200")
    void forgedHeadersDoNotBlockRealSession() throws Exception {
        MvcResult forged = mvc.perform(get("/api/v1/admin/overview")
                        .header("X-Gateway-Internal-Request-Id", "forged-2")
                        .header("X-Beiming-Actor-User-Id", "fake-owner")
                        .header("X-Beiming-Actor-Roles", "OWNER")
                        .header("Authorization", bearer(login("admin")))
                        .accept(MediaType.APPLICATION_JSON))
                .andReturn();
        // 伪造头被剥掉后走真实会话：返回体里的 actor 必须是登录的 admin，不是 fake-owner。
        assertThat(forged.getResponse().getStatus()).isEqualTo(200);
        assertThat(forged.getResponse().getContentAsString()).doesNotContain("fake-owner");
    }

    @Test
    @DisplayName("GATEWAY-GUARD-003 带合法签名的网关上下文照旧通过")
    void signedGatewayContextStillWorks() throws Exception {
        String requestId = "signed-1";
        String timestamp = Instant.now().toString();
        String signature = TrustedGatewayContext.sign(
                SIGNING_SECRET, "GET", "/api/v1/admin/overview", requestId,
                "gw-owner", "OWNER", "", timestamp, null, null);
        assertThat(signature).hasSize(64);

        JsonNode body = performJson(get("/api/v1/admin/overview")
                .header("X-Gateway-Internal-Request-Id", requestId)
                .header("X-Gateway-Internal-Timestamp", timestamp)
                .header("X-Gateway-Internal-Signature", signature)
                .header("X-Beiming-Actor-User-Id", "gw-owner")
                .header("X-Beiming-Actor-Roles", "OWNER"), 200);
        assertThat(body.at("/code").asInt()).isEqualTo(0);
    }

    @Test
    @DisplayName("GATEWAY-GUARD-004 签名不符 / 时间戳过期一律按伪造处理")
    void badSignatureOrStaleTimestampIsRejected() throws Exception {
        String stale = Instant.now().minusSeconds(600).toString();
        String staleSig = TrustedGatewayContext.sign(
                SIGNING_SECRET, "GET", "/api/v1/admin/overview", "stale-1",
                "gw-owner", "OWNER", "", stale, null, null);
        MvcResult staleResult = mvc.perform(get("/api/v1/admin/overview")
                        .header("X-Gateway-Internal-Request-Id", "stale-1")
                        .header("X-Gateway-Internal-Timestamp", stale)
                        .header("X-Gateway-Internal-Signature", staleSig)
                        .header("X-Beiming-Actor-User-Id", "gw-owner")
                        .header("X-Beiming-Actor-Roles", "OWNER")
                        .accept(MediaType.APPLICATION_JSON))
                .andReturn();
        assertThat(staleResult.getResponse().getStatus()).isEqualTo(401);

        MvcResult badSig = mvc.perform(get("/api/v1/admin/overview")
                        .header("X-Gateway-Internal-Request-Id", "bad-sig-1")
                        .header("X-Gateway-Internal-Timestamp", Instant.now().toString())
                        .header("X-Gateway-Internal-Signature", "0".repeat(64))
                        .header("X-Beiming-Actor-User-Id", "gw-owner")
                        .header("X-Beiming-Actor-Roles", "OWNER")
                        .accept(MediaType.APPLICATION_JSON))
                .andReturn();
        assertThat(badSig.getResponse().getStatus()).isEqualTo(401);
    }

    private String login(String username) throws Exception {
        JsonNode logged = performJson(post("/api/v1/auth/login")
                .contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsBytes(Map.of("username", username, "password", PASSWORD))), 200);
        return logged.at("/data/accessToken").asText();
    }

    private String bearer(String token) {
        return "Bearer " + token;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, int statusCode) throws Exception {
        MvcResult result = mvc.perform(builder.accept(MediaType.APPLICATION_JSON))
                .andExpect(status().is(statusCode))
                .andReturn();
        return json.readTree(result.getResponse().getContentAsString());
    }
}