package cn.beiming.community;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

/**
 * 社区「我的帖子 / 我的收藏 / 附件上传与读取 / 话题聚合 / 审核轨迹」的契约测试（2026-12-12 补）。
 *
 * <p>契约见 docs/api-reference.md「community 模块接口」→「我的帖子、收藏与附件」。
 * 这几条 2026-12-01 之后新增，此前只在路由守卫清单里露过面，没有任何请求打到。
 */
@SpringBootTest(classes = cn.beiming.engagement.EngagementCoreServiceApplication.class,
        properties = {"community.auth.stub-tokens-enabled=true", "server.port=8132", "community.test-controls.enabled=true", "beiming.community.post-interval-seconds=0"})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class CommunityUserSurfaceContractTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Test
    void myPostsReturnsOnlyOwnPostsAndHonoursStatusFilter() throws Exception {
        String boardId = createBoard("surface-posts");
        createPost(boardId, "own-draft", "member-user-1-token");
        String approvedId = createPost(boardId, "own-approved", "member-user-1-token").at("/data/postId").asText();
        submitPost(approvedId, "member-user-1-token");
        createPost(boardId, "other-post", "member-user-2-token");

        JsonNode all = performJson(get("/api/v1/community/me/posts").header("Authorization", bearer("member-user-1-token")), 200);
        assertThat(all.at("/data/total").asInt()).isEqualTo(2);
        assertThat(all.at("/data/items").size()).isEqualTo(2);
        // 倒序：后发的 approved 在前
        assertThat(all.at("/data/items/0/postId").asText()).isEqualTo(approvedId);
        for (JsonNode item : all.at("/data/items")) {
            assertThat(item.at("/author/userId").asText()).isEqualTo("member-user-1");
        }

        JsonNode drafts = performJson(get("/api/v1/community/me/posts").param("status", "DRAFT")
                .header("Authorization", bearer("member-user-1-token")), 200);
        assertThat(drafts.at("/data/total").asInt()).isEqualTo(1);
        assertThat(drafts.at("/data/items/0/status").asText()).isEqualTo("DRAFT");

        performJson(get("/api/v1/community/me/posts").param("status", "BAD")
                .header("Authorization", bearer("member-user-1-token")), 400, 40001);
        performJson(get("/api/v1/community/me/posts"), 401, 41000);
    }

    @Test
    void myFavoritesOnlyListsApprovedPosts() throws Exception {
        String boardId = createBoard("surface-favorites");
        // 草稿不是公开帖子：收藏走 requireVisiblePost，直接 404/49001，收藏集合里不会留下它
        String draftId = createPost(boardId, "fav-draft", "member-user-1-token").at("/data/postId").asText();
        performJson(post("/api/v1/community/me/posts/" + draftId + "/favorite")
                .header("Authorization", bearer("member-user-1-token")), 404, 49001);

        JsonNode hidden = performJson(get("/api/v1/community/me/favorites")
                .header("Authorization", bearer("member-user-1-token")), 200);
        assertThat(hidden.at("/data/total").asInt()).isZero();

        String approvedId = createPost(boardId, "fav-approved", "member-user-1-token").at("/data/postId").asText();
        submitPost(approvedId, "member-user-1-token");
        performJson(post("/api/v1/community/me/posts/" + approvedId + "/favorite")
                .header("Authorization", bearer("member-user-1-token")), 200);

        JsonNode visible = performJson(get("/api/v1/community/me/favorites")
                .header("Authorization", bearer("member-user-1-token")), 200);
        assertThat(visible.at("/data/total").asInt()).isEqualTo(1);
        assertThat(visible.at("/data/items/0/postId").asText()).isEqualTo(approvedId);

        performJson(org.springframework.test.web.servlet.request.MockMvcRequestBuilders
                .delete("/api/v1/community/me/posts/" + approvedId + "/favorite")
                .header("Authorization", bearer("member-user-1-token")), 200);
        JsonNode afterUnfavorite = performJson(get("/api/v1/community/me/favorites")
                .header("Authorization", bearer("member-user-1-token")), 200);
        assertThat(afterUnfavorite.at("/data/total").asInt()).isZero();
    }

    @Test
    void uploadImageThenReadItWithoutAuthorization() throws Exception {
        MockMultipartFile file = new MockMultipartFile("file", "tiny.png", "image/png", tinyPng());
        MvcResult result = mvc.perform(multipart("/api/v1/community/me/media").file(file)
                        .header("Authorization", bearer("member-user-1-token")))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode body = objectMapper.readTree(result.getResponse().getContentAsString());
        assertThat(body.at("/code").asInt()).isZero();
        JsonNode data = body.at("/data");
        assertThat(data.at("/mediaId").asText()).startsWith("media-");
        assertThat(data.at("/kind").asText()).isEqualTo("IMAGE");
        assertThat(data.at("/mimeType").asText()).isEqualTo("image/png");
        assertThat(data.at("/bytes").asLong()).isPositive();
        String url = data.at("/url").asText();
        assertThat(url).startsWith("/api/v1/community/media/");

        MvcResult served = mvc.perform(get(url)).andExpect(status().isOk()).andReturn();
        assertThat(served.getResponse().getContentType()).startsWith("image/png");
        assertThat(served.getResponse().getHeader("Cache-Control")).contains("max-age=31536000");
        assertThat(served.getResponse().getHeader("Accept-Ranges")).isEqualTo("bytes");

        performJson(get("/api/v1/community/media/not-exists-20261212.png"), 404, 40401);
        performJson(multipart("/api/v1/community/me/media")
                .file(new MockMultipartFile("file", "tiny.png", "image/png", tinyPng())), 401, 41000);
    }

    @Test
    void uploadRejectsEmptyAndUnsupportedFiles() throws Exception {
        performJson(multipart("/api/v1/community/me/media")
                .file(new MockMultipartFile("file", "empty.png", "image/png", new byte[0]))
                .header("Authorization", bearer("member-user-1-token")), 400, 40001);

        performJson(multipart("/api/v1/community/me/media")
                .file(new MockMultipartFile("file", "note.txt", "text/plain", "hello".getBytes()))
                .header("Authorization", bearer("member-user-1-token")), 400, 40002);
    }

    @Test
    void topicsOnlyAggregatePublishedPosts() throws Exception {
        String boardId = createBoard("surface-topics");
        // 普通用户发新标签：门槛（连续三天）不够时只剔除标签，不拦发帖，并在 skippedTopics 回传
        JsonNode draft = performJson(post("/api/v1/community/me/posts")
                        .header("Authorization", bearer("member-user-1-token")),
                postBody(boardId, "topic-draft", List.of("fresh-topic-20261212")), 201);
        assertThat(draft.at("/data/skippedTopics/0").asText()).isEqualTo("fresh-topic-20261212");

        JsonNode before = performJson(get("/api/v1/community/topics")
                .param("keyword", "fresh-topic-20261212"), 200);
        assertThat(before.at("/data/total").asInt()).isZero();

        // staff 不受门槛限制，标签直接生效
        JsonNode approved = createPost(boardId, "topic-approved", "admin-token", List.of("fresh-topic-20261212"));
        submitPost(approved.at("/data/postId").asText(), "admin-token");

        JsonNode after = performJson(get("/api/v1/community/topics")
                .param("keyword", "fresh-topic-20261212"), 200);
        assertThat(after.at("/data/total").asInt()).isEqualTo(1);
        assertThat(after.at("/data/items/0/tag").asText()).isEqualTo("fresh-topic-20261212");
        assertThat(after.at("/data/items/0/postCount").asInt()).isEqualTo(1);
    }

    @Test
    void moderationHistoryRequiresStaff() throws Exception {
        performJson(get("/api/v1/community/admin/moderation-history"), 401, 41000);
        performJson(get("/api/v1/community/admin/moderation-history")
                .header("Authorization", bearer("member-user-1-token")), 403, 42001);

        JsonNode staff = performJson(get("/api/v1/community/admin/moderation-history")
                .header("Authorization", bearer("admin-token")), 200);
        assertThat(staff.at("/data/items").isArray()).isTrue();
    }

    @Test
    void adminModerationListsCoverCommentsAndTickets() throws Exception {
        String boardId = createBoard("surface-admin-lists");
        String postId = createPost(boardId, "admin-list-post", "member-user-1-token").at("/data/postId").asText();
        submitPost(postId, "member-user-1-token");
        JsonNode comment = performJson(post("/api/v1/community/me/posts/" + postId + "/comments")
                        .header("Authorization", bearer("member-user-2-token")),
                Map.of("body", "后台列表契约用的评论", "idempotencyKey", "admin-list-comment"), 201);
        assertThat(comment.at("/data/commentId").asText()).isNotBlank();

        JsonNode comments = performJson(get("/api/v1/community/admin/comments")
                .header("Authorization", bearer("admin-token")), 200);
        assertThat(comments.at("/data/items").isArray()).isTrue();
        assertThat(comments.at("/data/total").asInt()).isGreaterThanOrEqualTo(1);

        performJson(get("/api/v1/community/admin/comments"), 401, 41000);
        performJson(get("/api/v1/community/admin/comments")
                .header("Authorization", bearer("member-user-1-token")), 403, 42001);
        performJson(get("/api/v1/community/admin/comments").param("page", "-1")
                .header("Authorization", bearer("admin-token")), 400, 40002);

        Map<String, Object> ticket = new LinkedHashMap<>();
        ticket.put("type", "OTHER");
        ticket.put("title", "后台工单列表契约");
        ticket.put("body", "用于覆盖 GET /admin/tickets 与详情。");
        ticket.put("idempotencyKey", "admin-list-ticket");
        JsonNode created = performJson(post("/api/v1/community/me/tickets")
                .header("Authorization", bearer("member-user-1-token")), ticket, 201);
        String ticketId = created.at("/data/ticketId").asText();
        assertThat(ticketId).isNotBlank();

        JsonNode tickets = performJson(get("/api/v1/community/admin/tickets")
                .header("Authorization", bearer("admin-token")), 200);
        assertThat(tickets.at("/data/items").isArray()).isTrue();

        JsonNode detail = performJson(get("/api/v1/community/admin/tickets/" + ticketId)
                .header("Authorization", bearer("admin-token")), 200);
        assertThat(detail.at("/data/ticketId").asText()).isEqualTo(ticketId);
        performJson(get("/api/v1/community/admin/tickets/no-such-20261212")
                .header("Authorization", bearer("admin-token")), 404, 49005);
    }

    @Test
    void postStateMachineRejectsIllegalTransitions() throws Exception {
        String boardId = createBoard("surface-state-machine");
        JsonNode draft = createPost(boardId, "state-machine-post", "member-user-1-token");
        String postId = draft.at("/data/postId").asText();
        assertThat(draft.at("/data/status").asText()).isEqualTo("DRAFT");

        // DRAFT 允许撤回（幂等地回到 DRAFT）
        JsonNode withdrawn = performJson(patch("/api/v1/community/me/posts/" + postId + "/withdraw")
                        .header("Authorization", bearer("member-user-1-token")),
                Map.<String, Object>of("reason", "状态机测试撤回"), 200);
        assertThat(withdrawn.at("/data/status").asText()).isEqualTo("DRAFT");

        // 提交后该板免审，直接 APPROVED
        JsonNode submitted = performJson(post("/api/v1/community/me/posts/" + postId + "/submit")
                        .header("Authorization", bearer("member-user-1-token")),
                Map.<String, Object>of("idempotencyKey", "state-submit-1"), 200);
        assertThat(submitted.at("/data/status").asText()).isEqualTo("APPROVED");

        // 已发布后再提交、再撤回都属于非法跃迁
        JsonNode resubmit = performJson(post("/api/v1/community/me/posts/" + postId + "/submit")
                        .header("Authorization", bearer("member-user-1-token")),
                Map.<String, Object>of("idempotencyKey", "state-submit-2"), 409);
        assertThat(resubmit.at("/code").asInt()).isEqualTo(49011);
        JsonNode rewithdraw = performJson(patch("/api/v1/community/me/posts/" + postId + "/withdraw")
                        .header("Authorization", bearer("member-user-1-token")),
                Map.<String, Object>of("reason", "已发布不可撤回"), 409);
        assertThat(rewithdraw.at("/code").asInt()).isEqualTo(49011);
    }

    @Test
    void idempotencyKeyReplayReturnsSamePostAndRejectsDifferentBody() throws Exception {
        String boardId = createBoard("surface-idempotency");
        JsonNode first = createPost(boardId, "idem-post-1", "member-user-1-token");
        String firstId = first.at("/data/postId").asText();

        // 同键同体：重放返回原响应体（状态码 200），不新建
        JsonNode replay = performJson(post("/api/v1/community/me/posts")
                .header("Authorization", bearer("member-user-1-token")),
                postBody(boardId, "idem-post-1", List.of("community")), 200);
        assertThat(replay.at("/data/postId").asText()).isEqualTo(firstId);

        // 同键不同体：拒绝
        Map<String, Object> different = new java.util.LinkedHashMap<>();
        different.put("boardId", boardId);
        different.put("title", "同键不同体的标题");
        different.put("summary", "社区帖子摘要");
        different.put("body", "社区帖子正文，覆盖审核和公开展示。");
        different.put("tags", List.of("community"));
        different.put("idempotencyKey", "idem-post-1");
        JsonNode conflict = performJson(post("/api/v1/community/me/posts")
                .header("Authorization", bearer("member-user-1-token")), different, 409);
        // community 用自己的幂等冲突码，不是全局 43002
        assertThat(conflict.at("/code").asInt()).isEqualTo(49017);

        JsonNode mine = performJson(get("/api/v1/community/me/posts")
                .header("Authorization", bearer("member-user-1-token")), 200);
        long sameTitle = 0;
        for (JsonNode item : mine.at("/data/items")) {
            if ("社区帖子标题".equals(item.at("/title").asText())) {
                sameTitle++;
            }
        }
        assertThat(sameTitle).isGreaterThanOrEqualTo(1);
    }

    // ---- helpers ----

    private String bearer(String token) {
        return "Bearer " + token;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, int status) throws Exception {
        MvcResult result = mvc.perform(builder.accept(MediaType.APPLICATION_JSON))
                .andExpect(status().is(status))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, int status, int code) throws Exception {
        JsonNode json = performJson(builder, status);
        assertThat(json.at("/code").asInt()).isEqualTo(code);
        return json;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Map<String, Object> body, int status) throws Exception {
        MvcResult result = mvc.perform(builder.contentType(MediaType.APPLICATION_JSON)
                        .accept(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(body)))
                .andExpect(status().is(status))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private String createBoard(String idempotencyKey) throws Exception {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("slug", "board-" + idempotencyKey);
        body.put("name", "社区板块");
        body.put("description", "用于用户面契约测试");
        body.put("visibility", "PUBLIC");
        body.put("status", "ACTIVE");
        body.put("allowedPostTypes", List.of("DISCUSSION", "QUESTION", "SUGGESTION", "RESOURCE_DISCUSSION"));
        body.put("tags", List.of("community", "test"));
        body.put("sortOrder", 10);
        body.put("reason", "创建社区板块");
        body.put("idempotencyKey", idempotencyKey);
        return performJson(post("/api/v1/community/admin/boards").header("Authorization", bearer("admin-token")),
                body, 201).at("/data/boardId").asText();
    }

    private Map<String, Object> postBody(String boardId, String idempotencyKey) {
        return postBody(boardId, idempotencyKey, List.of("community"));
    }

    private Map<String, Object> postBody(String boardId, String idempotencyKey, List<String> tags) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("boardId", boardId);
        body.put("type", "DISCUSSION");
        body.put("title", "社区帖子标题");
        body.put("summary", "社区帖子摘要");
        body.put("body", "社区帖子正文，覆盖审核和公开展示。");
        body.put("tags", tags);
        body.put("idempotencyKey", idempotencyKey);
        return body;
    }

    private JsonNode createPost(String boardId, String idempotencyKey, String token) throws Exception {
        return createPost(boardId, idempotencyKey, token, List.of("community"));
    }

    private JsonNode createPost(String boardId, String idempotencyKey, String token, List<String> tags) throws Exception {
        return performJson(post("/api/v1/community/me/posts").header("Authorization", bearer(token)),
                postBody(boardId, idempotencyKey, tags), 201);
    }

    private void submitPost(String postId, String token) throws Exception {
        JsonNode submitted = performJson(post("/api/v1/community/me/posts/" + postId + "/submit")
                .header("Authorization", bearer(token)), Map.of("idempotencyKey", "submit-" + postId), 200);
        assertThat(submitted.at("/data/status").asText()).isEqualTo("APPROVED");
    }

    private static byte[] tinyPng() {
        return Base64.getDecoder().decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==");
    }
}
