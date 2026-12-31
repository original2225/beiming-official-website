package cn.beiming.community;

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

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 发帖限频（2026-12-09 花蝉：「发帖加10s限制频率吧」）。
 *
 * <p>生产值 10 秒（{@code beiming.community.post-interval-seconds:10}）。这里用 1 秒 ——
 * 机制对不对跟窗口多长无关，1 秒能让用例跑完还在 1 秒内。
 *
 * <p>要证明的四件事：
 * <ol>
 *   <li>发一次之后立刻再发 → 429/42902；</li>
 *   <li>过了窗口就能再发；</li>
 *   <li>不同人之间互不影响（限的是人，不是全局）；</li>
 *   <li>被 400 拒掉的一次<b>不占</b>额度 —— 用户改完错字能马上重发，
 *       否则「违规了要罚站 10 秒」，体验上说不通。</li>
 * </ol>
 */
@SpringBootTest(classes = cn.beiming.engagement.EngagementCoreServiceApplication.class,
        properties = {"community.auth.stub-tokens-enabled=true", "server.port=8132", "community.test-controls.enabled=true",
                "beiming.community.post-interval-seconds=1"})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class CommunityPostRateLimitTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Test
    @DisplayName("同一人 1 秒内连发两次，第二次 429/42902；换个人不受影响；等过窗口可再发")
    void submitIsThrottledPerUser() throws Exception {
        String boardId = createBoard("rate-limit").at("/data/boardId").asText();

        String first = createPost(boardId, "member-user-1-token", "rl-post-1").at("/data/postId").asText();
        assertThat(submit(first, "member-user-1-token", "rl-submit-1").at("/data/status").asText()).isEqualTo("APPROVED");

        // 立刻再发：同一个人，撞窗口
        String second = createPost(boardId, "member-user-1-token", "rl-post-2").at("/data/postId").asText();
        JsonNode denied = performJson(post("/api/v1/community/me/posts/" + second + "/submit")
                .header("Authorization", bearer("member-user-1-token")), Map.of("idempotencyKey", "rl-submit-2"), 429, 42902);
        assertThat(denied.at("/message").asText()).contains("频繁");
        // 被拒之后帖子还是草稿，没有半发布状态。
        // 注意：社区没有 GET /me/posts/{postId} 单条接口（只有列表），
        // 所以从列表里按 postId 找 —— 别照其他模块的习惯编一个不存在的路由。
        String statusNow = null;
        for (JsonNode item : performJson(get("/api/v1/community/me/posts?pageSize=50")
                .header("Authorization", bearer("member-user-1-token")), 200).at("/data/items")) {
            if (second.equals(item.at("/postId").asText())) statusNow = item.at("/status").asText();
        }
        assertThat(statusNow).isEqualTo("DRAFT");

        // 另一个人发得出去 —— 限的是人，不是全站
        String other = createPost(boardId, "member-user-2-token", "rl-post-3").at("/data/postId").asText();
        assertThat(submit(other, "member-user-2-token", "rl-submit-3").at("/data/status").asText()).isEqualTo("APPROVED");

        // 等过窗口，同一个人也能再发
        Thread.sleep(1100);
        assertThat(submit(second, "member-user-1-token", "rl-submit-4").at("/data/status").asText()).isEqualTo("APPROVED");
    }

    @Test
    @DisplayName("被违规拦下的提交不占额度，改完可以立刻重发")
    void blockedSubmitDoesNotConsumeTheWindow() throws Exception {
        String boardId = createBoard("rate-limit-blocked").at("/data/boardId").asText();

        // 先用一条正常帖把第一次提交做掉
        String ok = createPost(boardId, "member-user-1-token", "rl-ok-post").at("/data/postId").asText();
        submit(ok, "member-user-1-token", "rl-ok-submit");

        // 窗口内改成违规内容提交 —— 应该报「违规」而不是「太频繁」
        String bad = createPost(boardId, "member-user-1-token", "rl-bad-post").at("/data/postId").asText();
        performJson(patch("/api/v1/community/me/posts/" + bad)
                        .header("Authorization", bearer("member-user-1-token")),
                Map.of("body", "需要代开发票的联系我，价格好商量。", "idempotencyKey", "rl-bad-update"), 200);
        // 注意：这里先撞的是限频（上一次提交才刚过去），限频在违规判定之前
        performJson(post("/api/v1/community/me/posts/" + bad + "/submit")
                .header("Authorization", bearer("member-user-1-token")), Map.of("idempotencyKey", "rl-bad-submit-1"), 429, 42902);

        // 过了窗口再提交违规内容 → 400/49024（违规判定生效）
        Thread.sleep(1100);
        performJson(post("/api/v1/community/me/posts/" + bad + "/submit")
                .header("Authorization", bearer("member-user-1-token")), Map.of("idempotencyKey", "rl-bad-submit-2"), 400, 49024);

        // 这次 400 不写时间戳：立刻把正文改干净再提交，应该成功而不是继续 429
        performJson(patch("/api/v1/community/me/posts/" + bad)
                        .header("Authorization", bearer("member-user-1-token")),
                Map.of("body", "这是一条正常的技术讨论，聊聊红石时钟的做法。", "idempotencyKey", "rl-bad-update-2"), 200);
        assertThat(submit(bad, "member-user-1-token", "rl-bad-submit-3").at("/data/status").asText()).isEqualTo("APPROVED");
    }

    private JsonNode createBoard(String key) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("slug", "board-" + key);
        body.put("name", "限频测试板块");
        body.put("description", "发帖限频用例");
        body.put("visibility", "PUBLIC");
        body.put("status", "ACTIVE");
        body.put("allowedPostTypes", List.of("DISCUSSION", "QUESTION"));
        body.put("tags", List.of("ratelimit"));
        body.put("sortOrder", 10);
        body.put("reason", "创建社区板块");
        body.put("idempotencyKey", key + "-board");
        return performJson(post("/api/v1/community/admin/boards").header("Authorization", bearer("admin-token")), body, 201);
    }

    private JsonNode createPost(String boardId, String token, String key) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("boardId", boardId);
        body.put("type", "DISCUSSION");
        body.put("title", "限频用例帖子 " + key);
        body.put("summary", "摘要");
        body.put("body", "这是一条正常的技术讨论，聊聊红石时钟的做法。");
        body.put("tags", List.of("ratelimit"));
        body.put("idempotencyKey", key);
        return performJson(post("/api/v1/community/me/posts").header("Authorization", bearer(token)), body, 201);
    }

    private JsonNode submit(String postId, String token, String key) throws Exception {
        return performJson(post("/api/v1/community/me/posts/" + postId + "/submit")
                .header("Authorization", bearer(token)), Map.of("idempotencyKey", key), 200);
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Map<String, Object> body, int status) throws Exception {
        MvcResult result = mvc.perform(builder.contentType(MediaType.APPLICATION_JSON).accept(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(status)).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Map<String, Object> body, int status, int code) throws Exception {
        JsonNode json = performJson(builder, body, status);
        assertThat(json.at("/code").asInt()).isEqualTo(code);
        return json;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, int status) throws Exception {
        MvcResult result = mvc.perform(builder.accept(MediaType.APPLICATION_JSON))
                .andExpect(status().is(status)).andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private String bearer(String token) {
        return "Bearer " + token;
    }
}
