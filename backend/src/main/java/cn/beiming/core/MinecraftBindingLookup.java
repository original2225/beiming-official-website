package cn.beiming.core;

import java.util.Optional;

/**
 * Minecraft 身份 → 账号的跨模块契约（2026-12-02）。
 *
 * <p>游戏服插件上报游玩事件时只知道玩家名/Minecraft ID，不知道官网的 {@code userId}。
 * 而 {@code auth_minecraft_bindings} 属于 auth 模块，profile 不得直接读 auth 的表
 * （AGENTS.md 的分层规则）。所以把「按 Minecraft ID 查绑定账号」收成一个只读方法，
 * 由 auth 实现，供 profile 的游玩记录上报使用。
 *
 * <p>与 {@link AccountAvatarStore} 同理放在 core：各模块源码边界扫描禁止出现跨模块包名。
 */
public interface MinecraftBindingLookup {

    /**
     * 按 Minecraft ID 查绑定账号。
     *
     * <p>Minecraft 玩家名大小写不敏感，匹配时一律大小写无关。
     *
     * @param minecraftId 玩家名或 Minecraft ID
     * @return 绑定的 auth 用户 ID；未绑定返回 {@link Optional#empty()}
     */
    Optional<String> userIdOfMinecraftId(String minecraftId);
}
