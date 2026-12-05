package cn.beiming.core;

import java.util.Map;

/**
 * 跨模块的「按 onboarding 申请查考生快照」入口。
 *
 * <p>为什么需要它：管理员统一发卷（{@code origin=UNIFIED}）要按一批申请 ID 出卷，
 * 而出卷必须知道考生是谁 —— 用户 ID、显示名、Minecraft 绑定、档案状态、方向、服型。
 * 这些字段全在 onboarding 的 {@code ApplicationRecord} 里。
 *
 * <p>{@code OnboardingDirectionResolver} 只给方向和服型，不够用；而 exam 不许直接
 * import {@code cn.beiming.onboarding.*}（源码边界扫描会拒），所以只能在这里开口。
 *
 * <p>刻意不抛异常：查不到返回 {@code null}，由调用方决定是逐条报错还是整体拒。
 *
 * <p>装配上必须与 {@code OnboardingDirectionResolver} 同样处理：由 onboarding 注册 Bean，
 * exam 侧用 {@code ObjectProvider} 取。**不要让 onboarding 反向依赖 exam**——那会成环，
 * 且构造器注入形成的环用 ObjectProvider / ApplicationContext / allow-circular-references
 * 都打不破（2026-12-05 实测四次失败）。
 */
public interface OnboardingApplicantResolver {

    /**
     * 按申请 ID 查考生快照。
     *
     * @param applicationId onboarding 申请 ID；为空或不存在返回 {@code null}
     * @return 申请快照；申请不存在返回 {@code null}
     */
    Applicant resolve(String applicationId);

    /**
     * 考生快照 —— 只交出卷必需的那几项，不把整个申请记录丢过来。
     *
     * @param applicationId   申请 ID
     * @param userId          考生用户 ID
     * @param displayName     考生显示名
     * @param minecraftBinding Minecraft 绑定快照，可能为 null
     * @param status          申请状态（PENDING / APPROVED / ...）；发卷时按它判难度与尝试类型
     * @param reviewDirection 审核方向
     * @param serverType      服型（SURVIVAL / MODPACK），可能为 null
     */
    record Applicant(
            String applicationId,
            String userId,
            String displayName,
            Map<String, Object> minecraftBinding,
            String status,
            String reviewDirection,
            String serverType) {
    }
}
