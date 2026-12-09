package cn.beiming.core;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.ConcurrentHashMap;

/**
 * 官网在线：某账号最近一次带有效会话的请求时刻（2026-12-09）。
 *
 * <p>和游戏在线是两件事。{@code play_sessions} 里 {@code left_at IS NULL} 说明人在游戏服里；
 * 这里说的是「人此刻在官网上点着东西」。花蝉 12-09 定的口径：档案页那个「在线」以后只表示官网在线，
 * 游戏在线另外用一张「正在游玩」卡片讲，并且两张都给别的玩家看。
 *
 * <p>为什么是进程内静态表而不是查库：
 * <ul>
 *   <li>{@code auth_sessions.last_seen_at} 只在登录、登出时落库，中间几十次请求一次都不写，
 *       拿它判在线会得到「昨天登录过的人今天还在线」。要在鉴权热路径上按请求写库，
 *       代价和噪声都不值得。</li>
 *   <li>在线本来就是易失状态：进程重启后所有人变离线，这比「显示一个两天前的在线」更诚实。</li>
 *   <li>当前后端是单实例（docker 单容器）。哪天拆成多实例，这张表要么换 Redis，要么接受各实例口径不一致 ——
 *       到那时再换，别现在为了假设的集群引依赖。</li>
 * </ul>
 *
 * <p>写入点在 {@code AuthStore.requireSessionInternal}：每个带 Bearer 且校验通过的请求都会 touch。
 * 无锁 ConcurrentHashMap，单次 put 的成本可以忽略。
 */
public final class OnlinePresence {

    /** 多久没请求算离线。5 分钟是「看一眼页面、切个标签再回来」不会掉线的长度。 */
    public static final Duration WINDOW = Duration.ofMinutes(5);

    private static final ConcurrentHashMap<String, Instant> LAST_SEEN = new ConcurrentHashMap<>();

    private OnlinePresence() {
    }

    /** 记一次活动。鉴权通过后调用，userId 为 null 时忽略。 */
    public static void touch(String userId) {
        if (userId == null || userId.isBlank()) {
            return;
        }
        LAST_SEEN.put(userId, Instant.now());
    }

    /** 最近一次活动时刻；从没在官网活动过返回 {@code null}。 */
    public static Instant lastSeen(String userId) {
        return userId == null ? null : LAST_SEEN.get(userId);
    }

    /**
     * 此刻是否在官网在线。
     *
     * <p>注意：读的时候顺手清掉过期项会把表变成有状态写操作，
     * 在并发读里做清理要格外小心。这里不做主动清理 —— 一个账号一条记录，
     * 用户量级是社区规模，留着不心疼。
     */
    public static boolean isOnline(String userId) {
        Instant seen = lastSeen(userId);
        return seen != null && seen.plus(WINDOW).isAfter(Instant.now());
    }

    /** 测试用：清空。生产代码不要调。 */
    public static void clear() {
        LAST_SEEN.clear();
    }
}
