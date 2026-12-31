package cn.beiming.community;

import cn.beiming.engagement.EngagementCoreServiceApplication;
import cn.beiming.engagement.persistence.CommunityPersistence;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.containers.PostgreSQLContainer;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 社区回读契约：写进去的板块/帖子/评论/投票/工单/处罚，重建模块实例后必须读得回来。
 *
 * <p>锁的是那个不报错的 bug：{@code CommunityPersistence} 只有写方法、一个 load 都没有，
 * 进程重启后 {@code CommunityStore} 的内存集合全空，整站社区内容直接消失，
 * 接口 200、库里有行、审计也写了，全程无异常无告警。这与 auth、exam、whitelist、attendance
 * 是同一个「假持久化」形态（第五例）。
 *
 * <p>必须在真实 PostgreSQL 上跑：内存模式下 loadXxx 返回空，「读得回来」无从验证
 * （这正是假持久化能一直绿的原因）。验证方式是「重建模块实例」而不是只看接口——
 * 只看接口会被内存响应模型冒充成持久化。
 */
@SpringBootTest(
        classes = EngagementCoreServiceApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {"community.auth.stub-tokens-enabled=true", 
                "spring.autoconfigure.exclude=",
                "spring.flyway.enabled=true",
                "community.test-controls.enabled=false",
                "beiming.community.post-interval-seconds=0"
        }
)
@Testcontainers
class CommunityReloadIntegrationTest {

    static {
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming_community_reload_pg")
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
    ObjectMapper objectMapper;

    @Autowired
    CommunityPersistence persistence;

    @Test
    @DisplayName("COMMUNITY-RELOAD-001 板块/帖子/评论/点赞/收藏/投票写库后，重建模块实例仍读得回")
    void writtenCommunityStateSurvivesModuleRebuild() throws Exception {
        // ---- 写入：管理员建板块 ----
        Map<String, Object> boardBody = new LinkedHashMap<>();
        boardBody.put("slug", "reload-probe-" + UUID.randomUUID().toString().substring(0, 8));
        boardBody.put("name", "Reload Probe Board");
        boardBody.put("description", "reload persistence probe");
        boardBody.put("visibility", "PUBLIC");
        boardBody.put("status", "ACTIVE");
        boardBody.put("allowedPostTypes", java.util.List.of("DISCUSSION", "QUESTION"));
        boardBody.put("tags", java.util.List.of("reload"));
        boardBody.put("sortOrder", 42);
        boardBody.put("reason", "reload probe board");
        boardBody.put("idempotencyKey", "reload-board-" + UUID.randomUUID());
        JsonNode boardResp = send(HttpMethod.POST, "/api/v1/community/admin/boards", boardBody, "admin-token", 201);
        String boardId = boardResp.at("/data/boardId").asText();
        assertThat(boardId).isNotBlank();

        // ---- 写入：用户发帖并提交 ----
        Map<String, Object> postBody = new LinkedHashMap<>();
        postBody.put("boardId", boardId);
        postBody.put("type", "DISCUSSION");
        postBody.put("title", "Reload Probe Post");
        postBody.put("summary", "reload persistence probe summary");
        postBody.put("body", "reload persistence probe body");
        postBody.put("tags", java.util.List.of("reload"));
        postBody.put("idempotencyKey", "reload-post-" + UUID.randomUUID());
        JsonNode postResp = send(HttpMethod.POST, "/api/v1/community/me/posts", postBody, "user-token", 201);
        String postId = postResp.at("/data/postId").asText();
        assertThat(postId).isNotBlank();

        Map<String, Object> submitBody = new LinkedHashMap<>();
        submitBody.put("idempotencyKey", "reload-submit-" + UUID.randomUUID());
        // 2026-12-09：正常内容 submit 即 APPROVED，不再走人工审核；
        // 这条用例要验证「审核动作产生的状态能活过模块重建」，所以先用可疑正文让它停在待审。
        Map<String, Object> patchBody = new LinkedHashMap<>(postBody);
        patchBody.put("body", "想一起玩的加我微信 abc12345 详聊。");
        patchBody.put("idempotencyKey", "reload-patch-" + UUID.randomUUID());
        send(HttpMethod.PATCH, "/api/v1/community/me/posts/" + postId, patchBody, "user-token", 200);
        send(HttpMethod.POST, "/api/v1/community/me/posts/" + postId + "/submit", submitBody, "user-token", 200);

        // ---- 写入：管理员审核通过 ----
        Map<String, Object> approveBody = new LinkedHashMap<>();
        approveBody.put("reviewComment", "ok");
        approveBody.put("reason", "reload approve");
        approveBody.put("idempotencyKey", "reload-approve-" + UUID.randomUUID());
        send(HttpMethod.PATCH, "/api/v1/community/admin/posts/" + postId + "/approve", approveBody, "admin-token", 200);

        // ---- 写入：评论 + 审核通过 ----
        Map<String, Object> commentBody = new LinkedHashMap<>();
        commentBody.put("body", "reload probe comment");
        commentBody.put("idempotencyKey", "reload-comment-" + UUID.randomUUID());
        JsonNode commentResp = send(HttpMethod.POST, "/api/v1/community/me/posts/" + postId + "/comments", commentBody, "user-token", 201);
        String commentId = commentResp.at("/data/commentId").asText();
        assertThat(commentId).isNotBlank();

        // 2026-12-03：正常评论创建即 APPROVED，重载测试不再需要人工通过这一步。

        // ---- 写入：点赞 + 收藏 ----
        Map<String, Object> likeBody = new LinkedHashMap<>();
        likeBody.put("idempotencyKey", "reload-like-" + UUID.randomUUID());
        send(HttpMethod.POST, "/api/v1/community/me/posts/" + postId + "/like", likeBody, "user-token", 200);

        Map<String, Object> favBody = new LinkedHashMap<>();
        favBody.put("idempotencyKey", "reload-fav-" + UUID.randomUUID());
        send(HttpMethod.POST, "/api/v1/community/me/posts/" + postId + "/favorite", favBody, "user-token", 200);

        // ---- 先直接查库，确认业务表确实有行（真落库基线） ----
        try (Connection connection = openConnection()) {
            assertThat(count(connection, "SELECT COUNT(*) FROM community_boards WHERE board_id = '" + boardId + "'"))
                    .as("板块必须真的落库").isEqualTo(1);
            assertThat(count(connection, "SELECT COUNT(*) FROM community_posts WHERE post_id = '" + postId + "'"))
                    .as("帖子必须真的落库").isEqualTo(1);
            assertThat(count(connection, "SELECT COUNT(*) FROM community_comments WHERE comment_id = '" + commentId + "'"))
                    .as("评论必须真的落库").isEqualTo(1);
            assertThat(count(connection, "SELECT COUNT(*) FROM community_reactions WHERE target_id = '" + postId + "' AND active = true"))
                    .as("点赞必须真的落库").isGreaterThanOrEqualTo(1);
            assertThat(count(connection, "SELECT COUNT(*) FROM community_favorites WHERE post_id = '" + postId + "' AND active = true"))
                    .as("收藏必须真的落库").isGreaterThanOrEqualTo(1);
        }

        // ---- 重建模块实例：模拟进程重启，从空内存开始，只靠库回读 ----
        CommunityStore rebuilt = new CommunityStore(new CommunityTestControls(false), persistence);
        rebuilt.hydrate();

        // ---- 断言：板块读回，字段一致 ----
        BoardRecord board = rebuilt.boardsSnapshot().get(boardId);
        assertThat(board).as("重启后板块必须读得回来，否则整站社区内容全丢").isNotNull();
        assertThat(board.name).isEqualTo("Reload Probe Board");
        assertThat(board.status).isEqualTo("ACTIVE");
        assertThat(board.sortOrder).isEqualTo(42);
        assertThat(board.allowedPostTypes).containsExactly("DISCUSSION", "QUESTION");
        assertThat(board.tags).containsExactly("reload");

        // ---- 断言：帖子读回，审核态与计数一致 ----
        PostRecord post = rebuilt.postsSnapshot().get(postId);
        assertThat(post).as("重启后帖子必须读得回来").isNotNull();
        assertThat(post.status).as("审核通过的帖子重启后不能退回草稿").isEqualTo("APPROVED");
        assertThat(post.title).isEqualTo("Reload Probe Post");
        assertThat(post.boardId).isEqualTo(boardId);
        assertThat(post.author).as("作者快照要读回，否则列表页作者列全空").isNotNull();
        assertThat(post.author.get("userId")).isEqualTo("user");
        assertThat(post.likeCount).as("点赞计数要读回").isEqualTo(1);
        assertThat(post.favoriteCount).as("收藏计数要读回").isEqualTo(1);

        // ---- 断言：评论读回 ----
        CommentRecord comment = rebuilt.commentsSnapshot().get(commentId);
        assertThat(comment).as("重启后评论必须读得回来").isNotNull();
        assertThat(comment.status).isEqualTo("APPROVED");
        assertThat(comment.postId).isEqualTo(postId);
        assertThat(comment.body).isEqualTo("reload probe comment");

        // ---- 断言：互动去重键重建（这条最容易被漏） ----
        assertThat(rebuilt.postLikesSnapshot()).as("点赞去重键不重建，重启后同一人再点一次会被判成首次，计数越点越多")
                .contains("user:POST:" + postId);
        assertThat(rebuilt.favoritesSnapshot()).as("收藏去重键不重建，取消收藏会找不到记录")
                .contains("user:POST:" + postId);

        // ---- 断言：主键序号推进（不推进的话新建板块会撞库里已有的 board-xxxx） ----
        assertThat(rebuilt.currentIdSeq()).as("idSeq 必须推进到已读回 ID 之上，否则新板块撞老主键")
                .isGreaterThanOrEqualTo(numericSuffix(boardId));

        System.out.println("SQL evidence: PostgreSQL community reload reconstructed board/post/comment and rebuilt like/favorite keys from community_* tables.");
    }

    @Test
    @DisplayName("COMMUNITY-RELOAD-002 覆盖式回读：库里没有的板块不会被内存残留复活")
    void hydrateOverwritesInsteadOfMerging() throws Exception {
        Map<String, Object> boardBody = new LinkedHashMap<>();
        boardBody.put("slug", "overwrite-probe-" + UUID.randomUUID().toString().substring(0, 8));
        boardBody.put("name", "Overwrite Probe Board");
        boardBody.put("description", "overwrite probe");
        boardBody.put("visibility", "PUBLIC");
        boardBody.put("status", "ACTIVE");
        boardBody.put("allowedPostTypes", java.util.List.of("DISCUSSION"));
        boardBody.put("tags", java.util.List.of("probe"));
        boardBody.put("sortOrder", 7);
        boardBody.put("reason", "overwrite probe");
        boardBody.put("idempotencyKey", "overwrite-board-" + UUID.randomUUID());
        JsonNode resp = send(HttpMethod.POST, "/api/v1/community/admin/boards", boardBody, "admin-token", 201);
        String boardId = resp.at("/data/boardId").asText();

        // 造一个「内存里有脏数据」的实例，再 hydrate：库里没有这行，回读后不该保留
        CommunityStore rebuilt = new CommunityStore(new CommunityTestControls(false), persistence);
        BoardRecord ghost = new BoardRecord();
        ghost.boardId = "board-999999";
        ghost.slug = "ghost";
        ghost.name = "Ghost Board";
        ghost.description = "should be wiped";
        ghost.visibility = "PUBLIC";
        ghost.status = "ACTIVE";
        rebuilt.boardsSnapshot().put(ghost.boardId, ghost);

        rebuilt.hydrate();

        assertThat(rebuilt.boardsSnapshot().containsKey(boardId)).as("库里的板块要在").isTrue();
        assertThat(rebuilt.boardsSnapshot().containsKey("board-999999"))
                .as("覆盖式回读：内存里库中没有的残留必须被清掉，不能合并复活").isFalse();

        System.out.println("SQL evidence: PostgreSQL community hydrate overwrote in-memory ghosts instead of merging.");
    }

    private int numericSuffix(String id) {
        int dash = id.lastIndexOf('-');
        return dash < 0 ? Integer.MIN_VALUE : Integer.parseInt(id.substring(dash + 1));
    }

    private long count(Connection connection, String sql) throws Exception {
        try (Statement statement = connection.createStatement();
             ResultSet result = statement.executeQuery(sql)) {
            assertThat(result.next()).isTrue();
            return result.getLong(1);
        }
    }

    private JsonNode send(HttpMethod method, String path, Map<String, Object> body, String token, int expectedStatus) throws Exception {
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .header(HttpHeaders.ACCEPT, MediaType.APPLICATION_JSON_VALUE);
        if (body == null) {
            builder.method(method.name(), HttpRequest.BodyPublishers.noBody());
        } else {
            builder.header(HttpHeaders.CONTENT_TYPE, MediaType.APPLICATION_JSON_VALUE)
                    .method(method.name(), HttpRequest.BodyPublishers.ofString(objectMapper.writeValueAsString(body)));
        }
        HttpResponse<String> response = HttpClient.newHttpClient().send(builder.build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode())
                .as("%s %s 期望 %s，实际 %s，body=%s", method, path, expectedStatus, response.statusCode(), response.body())
                .isEqualTo(expectedStatus);
        return objectMapper.readTree(response.body());
    }

    private static Connection openConnection() throws Exception {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
