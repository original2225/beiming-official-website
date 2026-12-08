package cn.beiming.admission.persistence;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;
import java.util.Map;

public interface OnboardingPersistence {
    void seed(List<Map<String, Object>> applications, List<Map<String, Object>> audits);

    /**
     * 读回所有入服申请（camelCase key，与 applicationView 同构）。
     *
     * 2026-12-08 补：此前这张表**只有写没有读**，加上 seed 每次启动 `DELETE`，
     * 入服申请（含服型 serverType、方向、确认记录）重启即全清 —— 玩家选了原版生电，
     * 重启后被当成整合包，方向考核拿错卷。没有异常、没有告警，属「假持久化」。
     * 内存模式（Noop）返回空集合，行为与以前一致。
     */
    List<Map<String, Object>> loadApplications();

    Map<String, Object> replay(String actorUserId, String scope, String idempotencyKey, String fingerprint);

    void persistApplicationWrite(HttpServletRequest request, String actorUserId, String actorRole, String scope, String action, String riskLevel, String beforeStatus, String afterStatus, String reason, String idempotencyKey, String fingerprint, Map<String, Object> application, Map<String, Object> responseBody, int responseCode);

    void persistConfirmationWrite(HttpServletRequest request, String actorUserId, String actorRole, String confirmationType, String action, String idempotencyKey, String fingerprint, Map<String, Object> application, Map<String, Object> confirmation, Map<String, Object> responseBody, int responseCode);

    void persistHandoff(HttpServletRequest request, String actorUserId, Map<String, Object> application, String targetModule, int handoffVersion, Map<String, Object> snapshot);

    Map<String, Object> counts();
}
