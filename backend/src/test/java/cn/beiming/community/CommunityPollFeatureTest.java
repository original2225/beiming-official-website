package cn.beiming.community;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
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
 * 2026-12-09 花蝉要的投票功能：发帖带投票 + 独立发起两种都要，结果默认投完才可见。
 *
 * 覆盖四件事，都是这轮新写的代码路径：
 * 1. 普通用户能发起投票（原来只有 ADMIN/OWNER 能建）。
 * 2. 独立投票不挂帖子（postId 为空）也能建 —— 库里 post_id 原来是 NOT NULL。
 * 3. AFTER_VOTE 时没投票的人看不到票数（票数是 null 不是 0）。
 * 4. 投票后立刻能看到，并且 myOptions 回显自己投的选项。
 */
@SpringBootTest(classes = cn.beiming.engagement.EngagementCoreServiceApplication.class, properties = {"community.auth.stub-tokens-enabled=true", 
        "server.port=8133",
        "community.test-controls.enabled=true",
        "beiming.community.post-interval-seconds=0"
})
@AutoConfigureMockMvc
@DirtiesContext(classMode = DirtiesContext.ClassMode.BEFORE_EACH_TEST_METHOD)
class CommunityPollFeatureTest {
    @Autowired
    MockMvc mvc;

    @Autowired
    ObjectMapper objectMapper;

    @Test
    void memberCanCreateDetachedPollWithoutAnyPost() throws Exception {
        // 不带 postId = 独立投票。原来 post_id 是 NOT NULL + 外键，这条建不出来。
        Map<String, Object> body = pollBody(null, "detached-poll", "AFTER_VOTE");
        JsonNode created = performJson(post("/api/v1/community/me/polls")
                .header("Authorization", bearer("member-user-1-token")), body, 201);
        assertThat(created.at("/data/pollId").asText()).isNotBlank();
        assertThat(created.at("/data/postId").isNull()).as("独立投票不该挂帖子").isTrue();
        assertThat(created.at("/data/status").asText()).isEqualTo("DRAFT");
        assertThat(created.at("/data/resultsVisibility").asText()).isEqualTo("AFTER_VOTE");
    }

    @Test
    void memberCannotAttachPollToSomeoneElsesPost() throws Exception {
        String postId = createAndApprove("poll-own-post");
        // member-user-2 想把它挂到 member-user-1 的帖子上 —— 必须拦掉，
        // 否则任何人都能往别人帖子下面塞投票。
        performJson(post("/api/v1/community/me/polls")
                .header("Authorization", bearer("member-user-2-token")),
                pollBody(postId, "poll-not-mine", "AFTER_VOTE"), 404, 49001);
    }

    @Test
    void memberCanAttachPollToOwnApprovedPost() throws Exception {
        String postId = createAndApprove("poll-own-approved");
        JsonNode created = performJson(post("/api/v1/community/me/polls")
                .header("Authorization", bearer("member-user-1-token")),
                pollBody(postId, "poll-attached", "AFTER_VOTE"), 201);
        assertThat(created.at("/data/postId").asText()).isEqualTo(postId);
    }

    @Test
    void afterVoteVisibilityHidesCountsUntilVoted() throws Exception {
        String pollId = createOpenPoll("poll-hide-until-vote", "AFTER_VOTE");
        String option0 = optionId(pollId, 0);

        // 没投票的人：选项看得见（要能渲染成按钮），票数是 null（不是 0）。
        JsonNode asOther = performJson(get("/api/v1/community/polls/" + pollId)
                .header("Authorization", bearer("member-user-2-token")), 200);
        assertThat(asOther.at("/data/hasVoted").asBoolean()).isFalse();
        assertThat(asOther.at("/data/voteCount").isNull())
                .as("投完才可见的投票，未投票时总票数必须是 null，不能被当成 0").isTrue();
        assertThat(asOther.at("/data/options/0/voteCount").isNull()).isTrue();
        assertThat(asOther.at("/data/options/0/label").asText()).isNotBlank();

        // 投一票之后本人立刻能看到结果。
        JsonNode voted = performJson(post("/api/v1/community/me/polls/" + pollId + "/votes")
                .header("Authorization", bearer("member-user-2-token")),
                Map.of("optionIds", List.of(option0), "idempotencyKey", "vote-first-cast"), 200);
        assertThat(voted.at("/data/hasVoted").asBoolean()).isTrue();
        assertThat(voted.at("/data/myOptions").toString()).contains(option0);
        assertThat(voted.at("/data/voteCount").asInt()).isEqualTo(1);
        assertThat(voted.at("/data/options/0/voteCount").asInt()).isEqualTo(1);

        // 另一个没投的人依旧看不到票数 —— 不能因为有人投过就对所有人公开。
        JsonNode stillHidden = performJson(get("/api/v1/community/polls/" + pollId)
                .header("Authorization", bearer("admin-token")), 200);
        assertThat(stillHidden.at("/data/hasVoted").asBoolean()).isFalse();
        assertThat(stillHidden.at("/data/voteCount").isNull()).isTrue();
    }

    @Test
    void alwaysVisibilityShowsCountsToEveryone() throws Exception {
        String pollId = createOpenPoll("poll-always", "ALWAYS");
        JsonNode asOther = performJson(get("/api/v1/community/polls/" + pollId)
                .header("Authorization", bearer("member-user-2-token")), 200);
        assertThat(asOther.at("/data/hasVoted").asBoolean()).isFalse();
        assertThat(asOther.at("/data/voteCount").asInt())
                .as("一直可见的投票，未投票也该看到票数（这里是 0）").isZero();
        assertThat(asOther.at("/data/options/0/voteCount").asInt()).isZero();
    }

    @Test
    void closedPollAlwaysRevealsCounts() throws Exception {
        String pollId = createOpenPoll("poll-closed-reveal", "AFTER_VOTE");
        performJson(patch("/api/v1/community/admin/polls/" + pollId + "/close")
                .header("Authorization", bearer("admin-token")),
                Map.of("reason", "结束投票", "idempotencyKey", "poll-close"), 200);

        // 结束之后就没必要再藏了，没投过的人也该看到最终结果。
        JsonNode asOther = performJson(get("/api/v1/community/polls/" + pollId)
                .header("Authorization", bearer("member-user-2-token")), 200);
        assertThat(asOther.at("/data/status").asText()).isEqualTo("CLOSED");
        assertThat(asOther.at("/data/voteCount").isNull())
                .as("已结束的投票一律公开票数").isFalse();
    }

    @Test
    void pollListOnlyExposesOpenAndClosedByDefault() throws Exception {
        createOpenPoll("poll-in-list", "ALWAYS");
        // 再建一个留在 DRAFT 的，默认列表不该出现它。
        performJson(post("/api/v1/community/me/polls")
                .header("Authorization", bearer("member-user-1-token")),
                pollBody(null, "poll-still-draft", "ALWAYS"), 201);

        JsonNode list = performJson(get("/api/v1/community/polls")
                .header("Authorization", bearer("member-user-2-token")), 200);
        assertThat(list.at("/data/items").isArray()).isTrue();
        assertThat(list.at("/data/items").size()).isEqualTo(1);
        assertThat(list.at("/data/items/0/status").asText()).isEqualTo("OPEN");
    }

    // ---------- helpers ----------

    private Map<String, Object> pollBody(String postId, String idempotencyKey, String resultsVisibility) {
        Map<String, Object> body = new LinkedHashMap<>();
        if (postId != null) body.put("postId", postId);
        body.put("title", "这周开哪个地形");
        body.put("description", "投票说明");
        body.put("options", List.of(
                Map.of("label", "平原"), Map.of("label", "山地"), Map.of("label", "海岛")));
        body.put("multipleChoice", false);
        body.put("minChoices", 1);
        body.put("maxChoices", 1);
        body.put("eligibleVisibility", "PUBLIC");
        body.put("anonymousResult", true);
        body.put("resultsVisibility", resultsVisibility);
        body.put("reason", "发起投票");
        body.put("idempotencyKey", idempotencyKey);
        return body;
    }

    /** 建一个投票并开放，返回 pollId。 */
    private String createOpenPoll(String idempotencyKey, String resultsVisibility) throws Exception {
        JsonNode created = performJson(post("/api/v1/community/me/polls")
                .header("Authorization", bearer("member-user-1-token")),
                pollBody(null, idempotencyKey, resultsVisibility), 201);
        String pollId = created.at("/data/pollId").asText();
        performJson(patch("/api/v1/community/admin/polls/" + pollId + "/open")
                .header("Authorization", bearer("admin-token")),
                Map.of("reason", "开放投票", "idempotencyKey", idempotencyKey + "-open"), 200);
        return pollId;
    }

    private String optionId(String pollId, int index) throws Exception {
        JsonNode poll = performJson(get("/api/v1/community/polls/" + pollId)
                .header("Authorization", bearer("member-user-1-token")), 200);
        return poll.at("/data/options/" + index + "/optionId").asText();
    }

    private String createAndApprove(String idempotencyKey) throws Exception {
        JsonNode post = performJson(post("/api/v1/community/me/posts")
                .header("Authorization", bearer("member-user-1-token")), postBody(idempotencyKey), 201);
        String postId = post.at("/data/postId").asText();
        JsonNode submitted = performJson(post("/api/v1/community/me/posts/" + postId + "/submit")
                        .header("Authorization", bearer("member-user-1-token")),
                Map.of("idempotencyKey", idempotencyKey + "-submit"), 200);
        if (!"APPROVED".equals(submitted.at("/data/status").asText())) {
            performJson(patch("/api/v1/community/admin/posts/" + postId + "/approve")
                    .header("Authorization", bearer("helper-token")),
                    Map.of("reason", "审核通过", "idempotencyKey", idempotencyKey + "-approve"), 200);
        }
        return postId;
    }

    private Map<String, Object> postBody(String idempotencyKey) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("boardId", "board-general");
        body.put("type", "DISCUSSION");
        body.put("title", "投票附着的帖子");
        body.put("summary", "摘要");
        body.put("body", "正文，用于承载一场投票。");
        body.put("tags", List.of("community"));
        body.put("idempotencyKey", idempotencyKey);
        return body;
    }

    private String bearer(String token) {
        return "Bearer " + token;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, int expectedStatus) throws Exception {
        MvcResult result = mvc.perform(builder.accept(MediaType.APPLICATION_JSON))
                .andExpect(status().is(expectedStatus))
                .andReturn();
        return objectMapper.readTree(result.getResponse().getContentAsString());
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Object body, int expectedStatus) throws Exception {
        return performJson(builder.contentType(MediaType.APPLICATION_JSON).content(objectMapper.writeValueAsString(body)),
                expectedStatus);
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, Object body, int expectedStatus, int expectedCode) throws Exception {
        JsonNode json = performJson(builder, body, expectedStatus);
        assertThat(json.at("/code").asInt()).isEqualTo(expectedCode);
        return json;
    }

    private JsonNode performJson(MockHttpServletRequestBuilder builder, int expectedStatus, int expectedCode) throws Exception {
        JsonNode json = performJson(builder, expectedStatus);
        assertThat(json.at("/code").asInt()).isEqualTo(expectedCode);
        return json;
    }
}
