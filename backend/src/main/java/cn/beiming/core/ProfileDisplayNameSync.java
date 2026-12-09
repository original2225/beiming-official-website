package cn.beiming.core;

/**
 * 跨模块的「账号显示名变更」同步入口。
 *
 * <p>问题背景：{@code profile_members.display_name_snapshot} 是建档那一刻的**快照**，
 * 由 {@code ProfileModule.activateMember} 从 {@code auth_users.display_name} 抄一份存下来。
 * 用户之后在个人档案页改昵称，只写 {@code auth_users}，快照不动，于是出现两个症状：
 * <ul>
 *   <li>公开成员名录、帖子/评论作者名里还是旧名（存量档案甚至是 {@code Usr<uuid>} 占位串）；</li>
 *   <li>本人档案页标题读的是档案视图，改完看起来「没变」。</li>
 * </ul>
 *
 * <p>这个接口把「改名后把快照跟上」收成一个幂等操作，由 profile 实现（它是 member 号与
 * 档案的唯一所有者），供 auth 在 {@code updateMyDisplayName} 成功后调用。
 * 放在 core 而不是任一侧的包里：与其他跨模块契约同理，各模块源码边界扫描禁止出现跨模块包名。
 *
 * <p>刻意不抛异常：档案不存在（账号还没考核通过）是正常情形，返回 {@code skipped} 即可；
 * 同步失败也不该把已经落库成功的改名整体回滚——调用方只记日志。
 */
public interface ProfileDisplayNameSync {

    /**
     * 把某账号的档案显示名快照刷成最新昵称。
     *
     * <p>幂等：快照已等于新昵称时直接返回 {@code UNCHANGED}，不产生写库与审计。
     *
     * @param userId      目标 auth 用户 ID
     * @param displayName 新的显示名（调用方已校验过长度与唯一性）
     * @param reason      审计原因
     * @return 同步结果
     */
    Result syncDisplayName(String userId, String displayName, String reason);

    /**
     * 同步结果。
     *
     * @param status {@code UPDATED} / {@code UNCHANGED} / {@code SKIPPED}（无档案）/ {@code FAILED}
     */
    record Result(Status status, String memberId, String failureReason) {

        public enum Status { UPDATED, UNCHANGED, SKIPPED, FAILED }

        public static Result updated(String memberId) {
            return new Result(Status.UPDATED, memberId, null);
        }

        public static Result unchanged(String memberId) {
            return new Result(Status.UNCHANGED, memberId, null);
        }

        public static Result skipped() {
            return new Result(Status.SKIPPED, null, null);
        }

        public static Result failed(String reason) {
            return new Result(Status.FAILED, null, reason);
        }
    }
}
