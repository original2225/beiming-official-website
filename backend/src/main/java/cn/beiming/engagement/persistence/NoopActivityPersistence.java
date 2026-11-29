package cn.beiming.engagement.persistence;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;
import java.util.Map;

public class NoopActivityPersistence implements ActivityPersistence {
    @Override
    public Map<String, Object> replay(String actorUserId, String scope, String idempotencyKey, String fingerprint) {
        return null;
    }

    @Override
    public void persistWrite(HttpServletRequest request, String actorUserId, String actorRole, String scope, String action,
                             String targetType, String targetId, String riskLevel, String beforeStatus, String afterStatus,
                             String reason, String idempotencyKey, String fingerprint, Map<String, Object> snapshot,
                             Map<String, Object> responseBody, int responseCode) {
    }

    @Override
    public Map<String, Object> counts() {
        return Map.of("storageMode", "IN_MEMORY");
    }

    // 内存模式没有库可读：一律返回空集合（不返回 null，让 hydrate 用「空就不替换」判定）。
    @Override
    public List<Map<String, Object>> loadActivities() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadRegistrations() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadResults() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadRewards() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadCandidates() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadAudits() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadIdempotencyRecords() {
        return List.of();
    }
}
