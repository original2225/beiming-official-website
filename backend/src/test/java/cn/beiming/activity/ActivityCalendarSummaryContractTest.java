package cn.beiming.activity;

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

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 活动日历摘要契约测试（2026-12-12 补）。
 *
 * <p>契约见 docs/api-reference.md「activity 模块接口」。此前该端点只在路由守卫清单里出现。
 */
@SpringBootTest(classes = cn.beiming.engagement.EngagementCoreServiceApplication.class,
        properties = {"activity.auth.stub-tokens-enabled=true", "server.port=8132", "activity.test-controls.enabled=true"})
@AutoConfigureMockMvc
class ActivityCalendarSummaryContractTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Test
    @DisplayName("GET /activity/calendar-summary 公开可读，items 为数组，不支持 sort 返回 400/40003")
    void calendarSummaryIsPublicAndValidatesSort() throws Exception {
        JsonNode body = performJson(get("/api/v1/activity/calendar-summary"), 200);
        assertThat(body.at("/code").asInt()).isZero();
        assertThat(body.at("/data/items").isArray()).isTrue();

        JsonNode ascending = performJson(get("/api/v1/activity/calendar-summary").param("sort", "startAt_asc"), 200);
        assertThat(ascending.at("/data/items").isArray()).isTrue();
        JsonNode descending = performJson(get("/api/v1/activity/calendar-summary").param("sort", "startAt_desc"), 200);
        assertThat(descending.at("/data/items").isArray()).isTrue();

        JsonNode invalid = performJson(get("/api/v1/activity/calendar-summary").param("sort", "createdAt_desc"), 400);
        assertThat(invalid.at("/code").asInt()).isEqualTo(40003);
    }

    private JsonNode performJson(org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder builder,
                                 int status) throws Exception {
        MvcResult result = mvc.perform(builder.accept(MediaType.APPLICATION_JSON))
                .andExpect(status().is(status))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }
}
