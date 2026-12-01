package cn.beiming.auth;

import cn.beiming.core.AccountAvatarStore;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;

/**
 * 账号级头像的存储实现（auth 侧，写 {@code auth_users.avatar_url}）。
 *
 * <p>为什么放在 auth：{@code auth_users} 这张表归 auth 所有，profile 模块不能碰；
 * 而个人档案页的头像属于账号，注册用户（{@code PENDING_PROFILE}、没有成员档案）
 * 也要能设置，所以由 auth 提供实现、profile 通过 {@link AccountAvatarStore} 契约使用。
 *
 * <p>无数据库（内存模式）时不做持久化：这类环境重启后不留状态，头像地址会丢，
 * 但不会有「库里有地址、磁盘没文件」的永久图裂。
 */
@Configuration
class AuthAccountAvatarConfig {

    @Bean
    @ConditionalOnMissingBean(AccountAvatarStore.class)
    AccountAvatarStore accountAvatarStore(ObjectProvider<JdbcTemplate> jdbcProvider) {
        return new JdbcAccountAvatarStore(jdbcProvider.getIfAvailable());
    }
}

class JdbcAccountAvatarStore implements AccountAvatarStore {

    private final JdbcTemplate jdbc;

    JdbcAccountAvatarStore(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public String avatarUrlOf(String userId) {
        if (jdbc == null || userId == null) {
            return null;
        }
        List<String> rows = jdbc.queryForList(
                "SELECT avatar_url FROM auth_users WHERE user_id = ?", String.class, userId);
        return rows.isEmpty() ? null : rows.get(0);
    }

    @Override
    public void saveAvatarUrl(String userId, String url) {
        if (jdbc == null || userId == null) {
            return;
        }
        jdbc.update(
                "UPDATE auth_users SET avatar_url = ?, updated_at = ? WHERE user_id = ?",
                url, OffsetDateTime.now(ZoneOffset.UTC), userId);
    }
}
