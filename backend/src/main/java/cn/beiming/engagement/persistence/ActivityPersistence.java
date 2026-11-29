package cn.beiming.engagement.persistence;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;
import java.util.Map;

public interface ActivityPersistence {
    Map<String, Object> replay(String actorUserId, String scope, String idempotencyKey, String fingerprint);

    void persistWrite(HttpServletRequest request, String actorUserId, String actorRole, String scope, String action,
                      String targetType, String targetId, String riskLevel, String beforeStatus, String afterStatus,
                      String reason, String idempotencyKey, String fingerprint, Map<String, Object> snapshot,
                      Map<String, Object> responseBody, int responseCode);

    Map<String, Object> counts();

    // ---- 回读：只写不读的模块不算落库（2026-11-29 补，口径见 docs/api-reference.md activity 章节） ----

    List<Map<String, Object>> loadActivities();

    List<Map<String, Object>> loadRegistrations();

    List<Map<String, Object>> loadResults();

    List<Map<String, Object>> loadRewards();

    List<Map<String, Object>> loadCandidates();

    List<Map<String, Object>> loadAudits();

    List<Map<String, Object>> loadIdempotencyRecords();
}
