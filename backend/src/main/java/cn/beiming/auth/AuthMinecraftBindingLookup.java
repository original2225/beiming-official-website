package cn.beiming.auth;

import cn.beiming.core.MinecraftBindingLookup;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;

import java.util.List;
import java.util.Optional;

/**
 * Minecraft 身份 → 账号的查询实现（auth 侧，读 {@code auth_minecraft_bindings}）。
 *
 * <p>为什么放在 auth：绑定表归 auth 所有，profile 不能直接读。游玩记录上报接口
 * 只拿到玩家名，需要换出 {@code userId} 才能落 {@code play_sessions}，
 * 所以由 auth 提供只读实现、profile 通过 {@link MinecraftBindingLookup} 契约使用。
 *
 * <p>无数据库时一律返回 empty：不存在的绑定和查不了库对上报来说都是「忽略这条事件」，
 * 不需要区分。
 */
@Configuration
class AuthMinecraftBindingConfig {

    @Bean
    @ConditionalOnMissingBean(MinecraftBindingLookup.class)
    MinecraftBindingLookup minecraftBindingLookup(ObjectProvider<JdbcTemplate> jdbcProvider) {
        return new JdbcMinecraftBindingLookup(jdbcProvider.getIfAvailable());
    }
}

class JdbcMinecraftBindingLookup implements MinecraftBindingLookup {

    private final JdbcTemplate jdbc;

    JdbcMinecraftBindingLookup(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    @Override
    public Optional<String> userIdOfMinecraftId(String minecraftId) {
        if (jdbc == null || minecraftId == null || minecraftId.isBlank()) {
            return Optional.empty();
        }
        // 玩家名大小写不敏感：游戏里写成 Steve 还是 steve 都是同一个人。
        List<String> rows = jdbc.queryForList(
                "SELECT user_id FROM auth_minecraft_bindings WHERE lower(minecraft_id) = lower(?) LIMIT 1",
                String.class, minecraftId.trim());
        return rows.isEmpty() ? Optional.empty() : Optional.of(rows.get(0));
    }
}
