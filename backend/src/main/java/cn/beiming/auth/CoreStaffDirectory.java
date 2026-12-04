package cn.beiming.auth;

import cn.beiming.core.StaffDirectory;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;

/**
 * 把 {@link StaffDirectory} 契约转给本模块的 {@link AuthRecipientDirectory}。
 *
 * <p>业务模块问「哪些人是协助者及以上」时只依赖 core 接口，不 import auth 包。
 */
@Component
class CoreStaffDirectory implements StaffDirectory {

    private final AuthRecipientDirectory directory;

    CoreStaffDirectory(AuthRecipientDirectory directory) {
        this.directory = directory;
    }

    @Override
    public List<String> staffUserIds(Set<String> roles) {
        return directory.userIdsWithAnyRole(roles);
    }
}
