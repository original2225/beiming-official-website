package cn.beiming.auth;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/**
 * 把「按角色取收件人」暴露给别的模块（通知、社区）。
 *
 * <p>{@code AuthStore} 是包内类，跨包注入不了；这里只做转发，账号数据仍归 auth 所有。
 */
@Component
public class AuthRecipientDirectory {

    private final AuthStore store;

    public AuthRecipientDirectory(AuthStore store) {
        this.store = store;
    }

    /** 持有任一指定角色、且账号可用的用户 id。 */
    public List<String> userIdsWithAnyRole(Set<String> roles) {
        return store.userIdsWithAnyRole(roles);
    }
}
