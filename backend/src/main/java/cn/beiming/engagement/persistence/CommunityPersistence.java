package cn.beiming.engagement.persistence;

import jakarta.servlet.http.HttpServletRequest;

import java.util.List;
import java.util.Map;

public interface CommunityPersistence {
    Map<String, Object> replay(String actorUserId, String scope, String idempotencyKey, String fingerprint);

    void persistWrite(HttpServletRequest request, String actorUserId, String actorRole, String scope, String action,
                      String targetType, String targetId, String riskLevel, String beforeStatus, String afterStatus,
                      String reason, String idempotencyKey, String fingerprint, Map<String, Object> snapshot,
                      Map<String, Object> responseBody, int responseCode);

    Map<String, Object> counts();

    /**
     * 只更新板块的 last_post_at。发帖是用户动作，但板块时间戳是派生字段，
     * 不该因此额外写一条业务审计/幂等记录（那会让「一次请求一条审计」的口径变脏）。
     * 实现方需保证只前进不后退。
     */
    void touchBoardLastPostAt(String boardId, String lastPostAt);

    // ── 回读契约（2026-11-29 补）──────────────────────────────────────────────
    //
    // 此前本接口只有写方法，一个读方法都没有：接口 200、库里有行、审计也写了，
    // 但后端一重启内存集合全空，板块/帖子/评论/工单/处罚全部静默消失。
    // 这与 auth、exam、whitelist、attendance 是同一个「假持久化」形态（第五例）。
    //
    // 返回行统一用 camelCase 键，由 CommunityStore.hydrate() 映射回记录对象；
    // 实现方只负责原样读库，不做业务判定。

    List<Map<String, Object>> loadBoards();

    List<Map<String, Object>> loadPosts();

    List<Map<String, Object>> loadComments();

    /** 只返回 active=true 的点赞，用于重建点赞去重键集合。 */
    List<Map<String, Object>> loadReactions();

    /** 只返回 active=true 的收藏。 */
    List<Map<String, Object>> loadFavorites();

    List<Map<String, Object>> loadPolls();

    List<Map<String, Object>> loadPollVotes();

    List<Map<String, Object>> loadReports();

    List<Map<String, Object>> loadTickets();

    /** 工单消息单独读回，由 hydrate 按 ticketId 归集进各自的 TicketRecord。 */
    List<Map<String, Object>> loadTicketMessages();

    List<Map<String, Object>> loadPenalties();

    /**
     * 审核轨迹：从 app_audit_logs 读社区模块的处置记录（时间倒序）。
     *
     * <p>内存里的 audits 是重启即清的，管理台「处理记录」要的是跨重启还在的账，
     * 所以单独读库。只取审核/处置类动作 —— 点赞、收藏这类计数动作一天几百条，
     * 混进来会把真正的处置记录淹掉。
     *
     * @param limit  取多少条
     * @param offset 跳过多少条
     */
    List<Map<String, Object>> loadModerationAudits(int limit, int offset);

    /** 审核轨迹总条数，分页用。 */
    long countModerationAudits();

    /**
     * 记录一条附件元数据。文件本体已经在磁盘上了，这里只落账。
     *
     * <p>顺序不能反：先落盘再写库，写库失败时调用方删掉文件。
     * 反过来库里有记录、磁盘没文件，就是永久图裂/视频裂。
     */
    void insertMedia(String mediaId, String uploaderUserId, String kind, String fileName,
                     String mimeType, long bytes);

    /**
     * 今天这个人在视频上已经用了多少字节。配额判断读它。
     *
     * <p>按自然日算（服务器时区零点起），不滚动 24 小时 —— 用户理解得了
     * 「今天还能传多少」，理解不了「过去 24 小时窗口」。
     */
    long videoBytesToday(String uploaderUserId);
}