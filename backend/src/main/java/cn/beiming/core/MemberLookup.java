package cn.beiming.core;

import java.util.Optional;

/**
 * 账号 → 成员编号的跨模块只读契约（2026-12-06）。
 *
 * <p>成员档案属于 profile 模块，{@code memberIdByUserId} 的表也是 profile 的表。
 * activity 的报名资格（{@code requiresMember}）需要知道「这个账号建档了没有」，
 * 但它在 {@code ResolvedSession} 里拿不到成员号 —— 而给 {@code ResolvedSession} 加字段
 * 会波及全部 12 个已接 {@code AuthSessionResolver} 的模块，代价远大于收益。
 *
 * <p>所以按 {@link MinecraftBindingLookup} 的同一套做法，把「按 userId 查成员号」收成一个
 * 只读方法：由 profile 实现，供其他模块查询。本接口不暴露任何写入能力，也不含成员状态字段——
 * 查得到成员号就意味着已完成建档激活，查不到就是没建档。
 *
 * <p>与 {@link AccountAvatarStore} / {@link MinecraftBindingLookup} 同理放在 core：
 * 各模块源码边界扫描禁止出现跨模块包名。
 */
public interface MemberLookup {

    /**
     * 按账号 ID 查成员编号。
     *
     * @param userId auth 的用户 ID
     * @return 成员编号；未建档返回 {@link Optional#empty()}（不抛异常，未建档是正常状态）
     */
    Optional<String> memberIdOf(String userId);
}
