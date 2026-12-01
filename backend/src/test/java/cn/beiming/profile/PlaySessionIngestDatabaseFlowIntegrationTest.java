package cn.beiming.profile;

import cn.beiming.core.BusinessCoreServiceApplication;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.client.TestRestTemplate;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.http.HttpEntity;
import org.springframework.http.HttpHeaders;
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
import java.sql.Statement;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 游玩记录上报的真落库验收（2026-12-02）。
 *
 * <p>契约测试里 writer 是 Noop，只能证明「接口形状对」；这个类用真 PostgreSQL 证明
 * 三件在 H2 上根本测不出来的事：部分唯一索引 {@code ux_play_sessions_open} 让重复 JOIN
 * 不再新增、{@code EXTRACT(EPOCH FROM ...)} 真能算出时长、LEAVE 只补最新一条未结束记录。
 */
@SpringBootTest(
        classes = BusinessCoreServiceApplication.class,
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = {
                "beiming.business-core.test-control-headers.enabled=true",
                "spring.autoconfigure.exclude=",
                "spring.flyway.enabled=true",
                "beiming.internal.play-session-key=test-play-session-key"
        }
)
@Testcontainers
class PlaySessionIngestDatabaseFlowIntegrationTest {

    static {
        System.setProperty("api.version", System.getProperty("api.version", "1.40"));
    }

    @Container
    static final PostgreSQLContainer<?> POSTGRES = new PostgreSQLContainer<>("postgres:16-alpine")
            .withDatabaseName("beiming_play_flow")
            .withUsername("beiming")
            .withPassword("beiming");

    @DynamicPropertySource
    static void postgresqlProperties(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
        registry.add("spring.datasource.driver-class-name", POSTGRES::getDriverClassName);
    }

    private static final String USER_ID = "play_flow_user";
    private static final String MINECRAFT_ID = "FlowSteve";
    private static final String SERVER = "生存一区";
    private static final String KEY = "test-play-session-key";
    private static final String ENDPOINT = "/api/v1/profile/internal/play-sessions/events";

    @LocalServerPort
    int port;

    @Autowired
    TestRestTemplate http;

    @Autowired
    ObjectMapper objectMapper;

    @Autowired
    PlaySessionReader playSessions;

    @BeforeEach
    void seedAccountAndBinding() throws Exception {
        try (Connection connection = openConnection(); Statement statement = connection.createStatement()) {
            statement.executeUpdate("DELETE FROM play_sessions WHERE user_id = '" + USER_ID + "'");
            statement.executeUpdate("DELETE FROM auth_minecraft_bindings WHERE user_id = '" + USER_ID + "'");
            statement.executeUpdate("DELETE FROM auth_users WHERE user_id = '" + USER_ID + "'");
            statement.executeUpdate("""
                    INSERT INTO auth_users (id, user_id, username, username_normalized, display_name,
                                            display_name_normalized, password_hash, roles, permissions,
                                            status, created_at, updated_at)
                    VALUES (gen_random_uuid(), 'play_flow_user', 'playflow', 'playflow', 'Play Flow',
                            'play flow', 'not-a-real-hash', '["USER"]'::jsonb, '[]'::jsonb,
                            'ACTIVE', now(), now())
                    """);
            statement.executeUpdate("""
                    INSERT INTO auth_minecraft_bindings (id, user_id, minecraft_id, minecraft_uuid, verified_at, source)
                    VALUES (gen_random_uuid(), 'play_flow_user', 'FlowSteve',
                            '00000000-0000-0000-0000-0000000000f1', now(), 'TEST')
                    """);
        }
    }

    @Test
    @DisplayName("PLAY-DB-001 JOIN 幂等 / LEAVE 补时长 / 未绑定玩家静默忽略")
    void joinLeaveAreIdempotentAndLeaveFillsDuration() throws Exception {
        // 1) 首次 JOIN：真的落一行
        JsonNode firstJoin = post(event("JOIN", "2026-12-02T10:00:00+08:00"));
        assertThat(firstJoin.path("code").asInt()).isZero();
        assertThat(firstJoin.path("data").path("applied").asBoolean()).isTrue();
        assertThat(countRows()).isEqualTo(1);

        // 2) 重复 JOIN（插件重连）：不再新增，applied=false
        JsonNode secondJoin = post(event("JOIN", "2026-12-02T10:05:00+08:00"));
        assertThat(secondJoin.path("data").path("applied").asBoolean()).isFalse();
        assertThat(countRows()).isEqualTo(1);

        // 3) LEAVE：补 left_at 与时长（10:00 → 11:00 = 3600 秒）
        JsonNode leave = post(event("LEAVE", "2026-12-02T11:00:00+08:00"));
        assertThat(leave.path("data").path("applied").asBoolean()).isTrue();
        try (Connection connection = openConnection(); Statement statement = connection.createStatement();
             ResultSet rs = statement.executeQuery(
                     "SELECT left_at IS NOT NULL AS closed, duration_seconds FROM play_sessions WHERE user_id = '"
                             + USER_ID + "'")) {
            assertThat(rs.next()).isTrue();
            assertThat(rs.getBoolean("closed")).isTrue();
            assertThat(rs.getInt("duration_seconds")).isEqualTo(3600);
        }

        // 4) 重复 LEAVE：没有未结束记录，applied=false，不报错
        JsonNode secondLeave = post(event("LEAVE", "2026-12-02T12:00:00+08:00"));
        assertThat(secondLeave.path("data").path("applied").asBoolean()).isFalse();

        // 5) 未绑定账号的玩家：202 + applied=false，一行都不写
        Map<String, Object> stranger = new LinkedHashMap<>();
        stranger.put("event", "JOIN");
        stranger.put("serverName", SERVER);
        stranger.put("playerName", "Nobody");
        stranger.put("minecraftId", "NobodyAtAll");
        JsonNode strangerResponse = post(stranger);
        assertThat(strangerResponse.path("data").path("applied").asBoolean()).isFalse();
        assertThat(countRows()).isEqualTo(1);

        // 6) 查询接口：未登录 401/41000
        ResponseEntity<String> anonymous = http.getForEntity(
                "http://127.0.0.1:" + port + "/api/v1/profile/me/play-sessions", String.class);
        assertThat(anonymous.getStatusCode().value()).isEqualTo(401);
        assertThat(objectMapper.readTree(anonymous.getBody()).path("code").asInt()).isEqualTo(41000);

        // 7) 直接验 reader：不走 HTTP 鉴权（测试里没有真密码哈希），只看汇总和序列化。
        //    时间列必须带时区 —— 返回裸墙钟时间会让前端按浏览器本地时区解析，差 8 小时。
        Map<String, Object> view = playSessions.view(USER_ID, 1, 20);
        @SuppressWarnings("unchecked")
        Map<String, Object> summary = (Map<String, Object>) view.get("summary");
        assertThat(summary.get("totalSeconds")).isEqualTo(3600L);
        assertThat(summary.get("sessionCount")).isEqualTo(1);
        assertThat((String) summary.get("lastPlayedAt")).endsWith("Z");
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> sessions = (List<Map<String, Object>>) view.get("sessions");
        assertThat(sessions).hasSize(1);
        assertThat((String) sessions.get(0).get("joinedAt")).endsWith("Z");
        assertThat((String) sessions.get(0).get("leftAt")).endsWith("Z");
        assertThat(sessions.get(0).get("durationSeconds")).isEqualTo(3600L);
    }

    private JsonNode post(Map<String, Object> body) throws Exception {
        HttpHeaders headers = new HttpHeaders();
        headers.setContentType(MediaType.APPLICATION_JSON);
        headers.set("X-Beiming-Node-Key", KEY);
        ResponseEntity<String> response = http.postForEntity(
                "http://127.0.0.1:" + port + ENDPOINT, new HttpEntity<>(body, headers), String.class);
        assertThat(response.getStatusCode().value()).isEqualTo(202);
        return objectMapper.readTree(response.getBody());
    }

    private Map<String, Object> event(String type, String occurredAt) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("event", type);
        body.put("serverName", SERVER);
        body.put("playerName", MINECRAFT_ID);
        body.put("minecraftId", MINECRAFT_ID);
        body.put("occurredAt", occurredAt);
        return body;
    }

    private int countRows() throws Exception {
        try (Connection connection = openConnection(); Statement statement = connection.createStatement();
             ResultSet rs = statement.executeQuery(
                     "SELECT COUNT(*) FROM play_sessions WHERE user_id = '" + USER_ID + "'")) {
            rs.next();
            return rs.getInt(1);
        }
    }

    private Connection openConnection() throws Exception {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
