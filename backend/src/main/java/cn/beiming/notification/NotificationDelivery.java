package cn.beiming.notification;

import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 让别的模块能发站内通知。
 *
 * <p>以前通知模块只有后台手动建消息的入口，业务事件（新举报、举报处理完）完全没接线，
 * 于是「管理员收到举报提醒」「举报人收到回执」这些全都不存在。
 */
@Component
public class NotificationDelivery {

    private final NotificationStore store;

    public NotificationDelivery(NotificationStore store) {
        this.store = store;
    }

    /**
     * 系统投递一条站内通知。
     *
     * @return 通知 id；收件人为空时返回 null（调用方不需要处理）
     */
    public String deliver(String title, String body, String type, String sourceModule, String sourceId,
                          String actionUrl, List<String> recipientUserIds) {
        return store.deliver(title, body, type, sourceModule, sourceId, actionUrl, recipientUserIds);
    }
}
