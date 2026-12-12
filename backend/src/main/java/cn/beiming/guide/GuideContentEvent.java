package cn.beiming.guide;

/**
 * 指南内容发生了值得通知的事。
 *
 * <p>为什么用事件而不是直接调通知模块：契约测试守着一条架构约束 ——
 * guide 模块的源码里不许出现 {@code cn.beiming.notification} / {@code cn.beiming.auth}
 * 这些别的业务包。指南确实需要「改完提醒所有管理员」，但不能靠 import 对方来实现，
 * 否则模块之间会越缠越紧，任何一边改签名都会连带另一边的测试。
 *
 * <p>所以方向反过来：指南只管喊一嗓子，谁关心谁自己来听。
 * 收件人是谁、发什么类型，都由通知侧决定，指南不需要知道系统里有哪些角色。
 *
 * @param kind           事件种类，见 {@link #UPDATED} 等常量
 * @param guideTitle     指南标题，用在通知正文里
 * @param detail         已经拼好的中文说明（谁改的、为什么）
 * @param targetId       被改的指南 id 或反馈 id
 * @param actionUrl      前端可跳转的地址
 * @param recipientUserId 只发给某一个用户时填；为 null 表示发给所有能管指南的人
 */
public record GuideContentEvent(
        String kind,
        String guideTitle,
        String detail,
        String targetId,
        String actionUrl,
        String recipientUserId) {

    /** 指南内容被修改。 */
    public static final String UPDATED = "GUIDE_UPDATED";
    /** 指南被撤回到某个历史版本。 */
    public static final String RESTORED = "GUIDE_RESTORED";
    /** 收到一条用户提交的修正建议。 */
    public static final String FEEDBACK_CREATED = "GUIDE_FEEDBACK";
    /** 管理员处理了某条修正建议，回执给提建议的人。 */
    public static final String FEEDBACK_RESOLVED = "GUIDE_FEEDBACK_RESULT";

    /** 成员投稿提交审核。收件人是能审稿的人，和「有人改了指南」不是一批。 */
    public static final String SUBMITTED = "GUIDE_SUBMITTED";
}
