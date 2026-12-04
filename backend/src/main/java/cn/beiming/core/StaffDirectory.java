package cn.beiming.core;

import java.util.List;
import java.util.Set;

/**
 * 按角色取收件人的契约。
 *
 * <p>和 {@link NotificationPublisher} 同一个理由：业务模块不许直接 import {@code cn.beiming.auth}，
 * 用它来问「哪些人是协助者及以上」。实现方在 auth 模块里。
 */
public interface StaffDirectory {

    /** 持有任一指定角色、且账号可用的用户 id。 */
    List<String> staffUserIds(Set<String> roles);
}
