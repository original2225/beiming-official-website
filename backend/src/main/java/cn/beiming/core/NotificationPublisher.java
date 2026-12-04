package cn.beiming.core;

import java.util.List;

/**
 * 站内通知投递契约。
 *
 * <p>业务模块（exam、whitelist 等）只依赖这个接口，**不直接依赖 {@code cn.beiming.notification} 包**：
 * 各模块的契约测试会扫源码，出现 {@code cn.beiming.notification.} 直接判失败。
 * 实现方在 notification 模块里，转发给真正的投递口。
 */
public interface NotificationPublisher {

    /**
     * 系统投递一条站内通知。
     *
     * @return 通知 id；收件人为空时返回 null（调用方不需要处理）
     */
    String deliver(String title, String body, String type, String sourceModule, String sourceId,
                   String actionUrl, List<String> recipientUserIds);
}
