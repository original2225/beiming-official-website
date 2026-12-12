package cn.beiming.notification;

import cn.beiming.auth.AuthRecipientDirectory;
import cn.beiming.guide.GuideContentEvent;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/**
 * 把指南模块抛出的事件翻成站内通知。
 *
 * <p>方向是「指南喊一声、通知侧来听」，不是「指南直接调通知模块」——
 * guide 的契约测试守着一条边界：它的源码里不许出现其他业务包的名字。
 * 收件人算谁、消息叫什么标题，都是通知这边的事，指南不需要了解系统里有哪些角色。
 *
 * <p>监听器整个吞异常：通知是副作用，投递失败不能让一次已经生效的内容修改看起来失败。
 */
@Component
class GuideNotificationListener {

    private static final Logger LOG = LoggerFactory.getLogger(GuideNotificationListener.class);

    private final NotificationDelivery delivery;
    private final AuthRecipientDirectory recipientDirectory;

    GuideNotificationListener(NotificationDelivery delivery, AuthRecipientDirectory recipientDirectory) {
        this.delivery = delivery;
        this.recipientDirectory = recipientDirectory;
    }

    @EventListener
    public void onGuideContentEvent(GuideContentEvent event) {
        try {
            List<String> recipients = event.recipientUserId() != null
                    ? List.of(event.recipientUserId())
                    // 投稿要有人审：HELPER 也能过审，漏掉他们这条通知就没人接。
                    // 其余「指南有改动」类消息仍只发 ADMIN / OWNER —— 他们才负责改。
                    : recipientDirectory.userIdsWithAnyRole(
                            GuideContentEvent.SUBMITTED.equals(event.kind())
                                    ? Set.of("OWNER", "ADMIN", "HELPER")
                                    : Set.of("OWNER", "ADMIN"));
            if (recipients.isEmpty()) {
                return;
            }
            // type 必须是 notification_messages_type_check 白名单内的值；event.kind() 是
            // GUIDE_UPDATED 这类细分值，会被 CHECK 拒掉。细分语义进 sourceModule/sourceId，
            // 文案由 titleFor(event) 承担。
            delivery.deliver(titleFor(event), event.detail(), "CONTENT", "GUIDE",
                    event.targetId(), event.actionUrl(), recipients);
        } catch (RuntimeException exception) {
            // 通知失败不参与主流程成败，但必须留痕：静默吞掉会让「通知从来没到」无人察觉。
            LOG.warn("guide notification failed: kind={} target={}", event.kind(), event.targetId(), exception);
        }
    }

    private static String titleFor(GuideContentEvent event) {
        return switch (event.kind() == null ? "" : event.kind()) {
            case GuideContentEvent.UPDATED -> "指南有修改：" + event.guideTitle();
            case GuideContentEvent.RESTORED -> "指南有撤回：" + event.guideTitle();
            case GuideContentEvent.FEEDBACK_CREATED -> "指南收到一条修正建议";
            case GuideContentEvent.FEEDBACK_RESOLVED -> "你的指南修正建议已处理";
            case GuideContentEvent.SUBMITTED -> "有新的指南投稿待审核：" + event.guideTitle();
            default -> "指南有变动";
        };
    }
}
