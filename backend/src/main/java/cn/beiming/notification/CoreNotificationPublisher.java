package cn.beiming.notification;

import cn.beiming.core.NotificationPublisher;
import org.springframework.stereotype.Component;

import java.util.List;

/**
 * 把 {@link NotificationPublisher} 契约转给本模块的 {@link NotificationDelivery}。
 *
 * <p>其他业务模块（exam、whitelist）只认 core 里的接口；模块边界靠这层转发隔开，
 * 它们的源码里不会出现 {@code cn.beiming.notification.}。
 */
@Component
class CoreNotificationPublisher implements NotificationPublisher {

    private final NotificationDelivery delivery;

    CoreNotificationPublisher(NotificationDelivery delivery) {
        this.delivery = delivery;
    }

    @Override
    public String deliver(String title, String body, String type, String sourceModule, String sourceId,
                          String actionUrl, List<String> recipientUserIds) {
        return delivery.deliver(title, body, type, sourceModule, sourceId, actionUrl, recipientUserIds);
    }
}
