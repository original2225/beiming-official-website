package cn.beiming.engagement.persistence;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;
import java.util.Map;

/**
 * 内存模式下的旁路实现：写操作全部丢弃，读回一律返回空集合。
 *
 * <p>返回空集合而不是 null，是因为 {@code CommunityStore.hydrate()} 用「读回为空就不替换内存」
 * 的判据来决定是否接管状态——null 会让调用方被迫写判空分支，也容易把「没有存储」
 * 和「存储读失败」混成一件事。
 */
public class NoopCommunityPersistence implements CommunityPersistence {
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

    @Override
    public void touchBoardLastPostAt(String boardId, String lastPostAt) {
        // 内存模式下 store 的 BoardRecord 已经是唯一真相，没有第二份要同步。
    }

    @Override
    public List<Map<String, Object>> loadBoards() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadPosts() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadComments() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadReactions() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadFavorites() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadPolls() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadPollVotes() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadReports() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadTickets() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadTicketMessages() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadPenalties() {
        return List.of();
    }

    @Override
    public List<Map<String, Object>> loadModerationAudits(int limit, int offset) {
        return List.of();
    }

    @Override
    public long countModerationAudits() {
        return 0L;
    }

    @Override
    public void insertMedia(String mediaId, String uploaderUserId, String kind, String fileName,
                            String mimeType, long bytes) {
        // 无库模式不记账；配额因此形同不设限，只在本机没接 Postgres 时才会走到。
    }

    @Override
    public long videoBytesToday(String uploaderUserId) {
        return 0L;
    }
}
