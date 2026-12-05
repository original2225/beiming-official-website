package cn.beiming.core;

/**
 * 考试闸门的全局持有者。
 *
 * <p>为什么不用 Spring 注入：onboardingStore 与 examStore 互相依赖
 * （examStore 靠 onboardingDirectionResolver 取方向，方向选择又要求通用卷先过），
 * 而且 {@code store.seed()} 在启动期就会走到闸门判定。试过的写法：
 * {@code @Bean} 参数直接注入 → 四跳环；{@code ObjectProvider} → Spring 的静态图分析
 * 仍把泛型实参记成依赖，环还在；{@code Supplier} → 环短了一跳但仍在；
 * {@code ApplicationContext} 参数 → 环依然报；{@code allow-circular-references=true}
 * → 全是构造器注入，Spring 没法用代理打破，直接报 "could not be broken"。</p>
 *
 * <p>静态持有不产生任何 bean 依赖边，图上的环彻底消失。写入端是 exam 模块的
 * {@code examGateResolver} bean，读端是 onboarding / whitelist。取不到时返回 null，
 * 调用方按「不做限制」处理——宁可放行也不能把人锁在流程外。</p>
 */
public final class ExamGateHolder {

    private static volatile ExamGateResolver resolver;

    private ExamGateHolder() {
    }

    public static void install(ExamGateResolver value) {
        resolver = value;
    }

    public static ExamGateResolver get() {
        return resolver;
    }
}
