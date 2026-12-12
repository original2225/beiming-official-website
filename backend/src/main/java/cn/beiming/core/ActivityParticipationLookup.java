package cn.beiming.core;

/**
 * 账号 → 活动参与概况的跨模块只读契约（2026-12-12）。
 *
 * <p>成员详情页要展示「参加过几次活动、到场几次、拿过几次奖」，但报名与奖励都属于
 * activity 模块。按 {@link MemberLookup} 的同一套做法收成只读方法：由 activity 实现，
 * 供 profile 查询。接口不含任何写入能力，也不暴露活动详情——profile 只拿来出计数。
 *
 * <p>计数口径与 activity 自己的结果统计保持一致：报名不含 {@code CANCELED}/{@code REJECTED}，
 * 按活动去重；到场以 {@code CHECKED_IN} 为准；获奖不含已撤销的。
 */
public interface ActivityParticipationLookup {

    Participation summaryOf(String userId);

    /**
     * @param registrations 报名过（未取消、未被拒）的活动数，按活动去重
     * @param attended      实际到场（{@code CHECKED_IN}）的次数
     * @param awards        获奖的活动数（未撤销），按活动去重
     * @param lastParticipatedAt 最近一次报名时间（ISO-8601），没有则 {@code null}
     */
    record Participation(int registrations, int attended, int awards, String lastParticipatedAt) {
        public static final Participation EMPTY = new Participation(0, 0, 0, null);
    }
}
