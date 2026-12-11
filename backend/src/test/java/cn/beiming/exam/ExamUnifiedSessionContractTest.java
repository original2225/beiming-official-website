package cn.beiming.exam;

import cn.beiming.admission.AdmissionCoreServiceApplication;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 统一发卷 POST /exams/admin/sessions/unified 的契约测试（2026-12-12 补）。
 *
 * <p>契约见 docs/api-reference.md「exam 模块接口」。此前该端点零请求，只有路由守卫清单提到过。
 */
@SpringBootTest(classes = AdmissionCoreServiceApplication.class, properties = {
        "server.port=8131", "exam.test-controls.enabled=true", "exam.auth.stub-tokens-enabled=true"})
@AutoConfigureMockMvc
class ExamUnifiedSessionContractTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Test
    @DisplayName("统一发卷：鉴权分级、必填字段、单条失败不拖垮整批")
    void unifiedSessionsEnforceAuthAndPerApplicationTolerance() throws Exception {
        Map<String, Object> valid = new LinkedHashMap<>();
        valid.put("reason", "批量发卷契约测试");
        valid.put("applications", List.of("app-not-exist-20261212"));
        valid.put("idempotencyKey", "unified-contract-1");

        // 认证与权限：无 token 401、HELPER 403（发卷归 ADMIN/OWNER）
        performJson(post("/api/v1/exams/admin/sessions/unified"), valid, 401, 41000);
        performJson(post("/api/v1/exams/admin/sessions/unified").header("Authorization", bearer("helper-token")),
                valid, 403, 42001);

        // 必填字段
        Map<String, Object> noApplications = new LinkedHashMap<>(valid);
        noApplications.remove("applications");
        performJson(post("/api/v1/exams/admin/sessions/unified").header("Authorization", bearer("admin-token")),
                noApplications, 400, 40001);

        Map<String, Object> noReason = new LinkedHashMap<>(valid);
        noReason.remove("reason");
        performJson(post("/api/v1/exams/admin/sessions/unified").header("Authorization", bearer("admin-token")),
                noReason, 400, 40001);

        // 超过单批上限 50 直接拒绝
        List<String> tooMany = new ArrayList<>();
        for (int i = 0; i < 51; i++) {
            tooMany.add("app-bulk-" + i);
        }
        Map<String, Object> bulk = new LinkedHashMap<>(valid);
        bulk.put("applications", tooMany);
        bulk.put("idempotencyKey", "unified-contract-bulk");
        performJson(post("/api/v1/exams/admin/sessions/unified").header("Authorization", bearer("admin-token")),
                bulk, 400, 40001);

        // 不存在的申请不整批失败，进 skipped 并带 43910
        JsonNode body = performJson(post("/api/v1/exams/admin/sessions/unified")
                .header("Authorization", bearer("admin-token")), valid, 200);
        assertThat(body.at("/data/skippedTotal").asInt()).isEqualTo(1);
        assertThat(body.at("/data/skipped/0/applicationId").asText()).isEqualTo("app-not-exist-20261212");
        assertThat(body.at("/data/skipped/0/code").asInt()).isEqualTo(43910);
        assertThat(body.at("/data/issuedTotal").asInt()).isZero();
    }

    private String bearer(String token) {
        return "Bearer " + token;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Map<String, Object> body, int status) throws Exception {
        MvcResult result = mvc.perform(builder.contentType(MediaType.APPLICATION_JSON)
                        .accept(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(status))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Map<String, Object> body, int status, int code)
            throws Exception {
        JsonNode json = performJson(builder, body, status);
        assertThat(json.at("/code").asInt()).isEqualTo(code);
        return json;
    }
}
