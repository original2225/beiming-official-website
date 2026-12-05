package cn.beiming.core;

/**
 * 让 onboarding / 白名单查「考核考到哪一轮了」。
 *
 * <p>入服流程改成分轮之后，onboarding 必须能判断「通用卷过了没」才能解锁「选方向」，
 * 但 onboarding 不能直接 import exam 包（各模块契约测试会扫源码，跨业务包直接依赖直接判失败）。
 * 所以这里只放一个只读接口，实现方在 exam 模块里，按需注入 {@code ObjectProvider}。
 */
public interface ExamGateResolver {

    /** 通用守则卷是否已经通过（GENERAL 轮、result == PASSED）。没通过之前不许选方向、不许出方向卷。 */
    boolean generalExamPassed(String userId);

    /** 指定方向的方向卷是否已经通过（DIRECTION 轮、该方向、result == PASSED）。整合包不考这一轮，恒为 false。 */
    boolean directionExamPassed(String userId, String reviewDirection);
}
