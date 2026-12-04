package cn.beiming.admission.persistence;

import cn.beiming.core.OnlineMapSnapshotStore;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 在线地图整包快照的持久化实现（照 guide_snapshot / material_snapshot 的模式）。
 *
 * <p>为什么放在 persistence 层而不是 onlinemap 包里：onlinemap 的契约测试明令禁止该模块出现
 * {@code Repository} / {@code JdbcTemplate}（模块不许直接碰数据库），所以实现放这里，
 * 模块通过 {@link OnlineMapSnapshotStore} 契约使用。
 *
 * <p>为什么是整包快照而不是分表：地图元数据是几个 provider、每服几层、几十个标记的量级，
 * 读多写少；单行 jsonb 覆盖写，回读只需一处还原。
 */
@Component
class OnlineMapPostgresSnapshotStore implements OnlineMapSnapshotStore {

    private static final String SNAPSHOT_ID = "default";

    private final JdbcTemplate jdbc;
    private final ObjectMapper mapper;

    OnlineMapPostgresSnapshotStore(ObjectProvider<JdbcTemplate> jdbcProvider, ObjectMapper mapper) {
        this.jdbc = jdbcProvider.getIfAvailable();
        // 地图实体（OnlineMapProvider 等）的字段是包私有的，没有任何 getter：
        // 用全局 ObjectMapper 默认的 PUBLIC_ONLY 可见性序列化会直接抛
        // 「No serializer found」——线上表现是快照一行都写不进去（2026-12-05 实测）。
        // 这里要一份只看字段的副本，别去改全局 mapper 影响别的模块的响应格式。
        this.mapper = mapper.copy()
                .setVisibility(com.fasterxml.jackson.annotation.PropertyAccessor.FIELD,
                        com.fasterxml.jackson.annotation.JsonAutoDetect.Visibility.ANY)
                .setVisibility(com.fasterxml.jackson.annotation.PropertyAccessor.GETTER,
                        com.fasterxml.jackson.annotation.JsonAutoDetect.Visibility.NONE)
                .setVisibility(com.fasterxml.jackson.annotation.PropertyAccessor.IS_GETTER,
                        com.fasterxml.jackson.annotation.JsonAutoDetect.Visibility.NONE);
    }

    @Override
    public boolean enabled() {
        return jdbc != null;
    }

    @Override
    public Map<String, Object> load() {
        if (!enabled()) return null;
        List<String> rows = jdbc.query(
                "SELECT payload::text FROM online_map_snapshot WHERE id = ?",
                (rs, rowNum) -> rs.getString(1),
                SNAPSHOT_ID);
        if (rows.isEmpty() || rows.get(0) == null || rows.get(0).isBlank()) return null;
        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> payload = mapper.readValue(rows.get(0), Map.class);
            return payload;
        } catch (Exception exception) {
            throw new IllegalStateException("invalid online_map_snapshot payload", exception);
        }
    }

    @Override
    public void save(Map<String, Object> payload) {
        if (!enabled()) return;
        String json;
        try {
            json = mapper.writeValueAsString(payload);
        } catch (Exception exception) {
            throw new IllegalStateException("cannot serialize online map snapshot", exception);
        }
        jdbc.update("""
                INSERT INTO online_map_snapshot(id, payload, updated_at)
                VALUES (?, CAST(? AS jsonb), now())
                ON CONFLICT (id) DO UPDATE SET payload = EXCLUDED.payload, updated_at = now()
                """, SNAPSHOT_ID, json);
    }

    @Override
    public <T> List<T> list(Map<String, Object> payload, String key, Class<T> type) {
        Object raw = payload.get(key);
        if (!(raw instanceof List<?> items)) return new ArrayList<>();
        List<T> result = new ArrayList<>();
        for (Object item : items) {
            if (item == null) continue;
            result.add(mapper.convertValue(item, type));
        }
        return result;
    }

    @Override
    @SuppressWarnings("unchecked")
    public Map<String, Map<String, Object>> mapOfMaps(Map<String, Object> payload, String key) {
        Object raw = payload.get(key);
        if (!(raw instanceof Map<?, ?> map)) return new LinkedHashMap<>();
        Map<String, Map<String, Object>> result = new LinkedHashMap<>();
        map.forEach((k, v) -> {
            if (v instanceof Map<?, ?> value) {
                Map<String, Object> copy = new LinkedHashMap<>();
                value.forEach((vk, vv) -> copy.put(String.valueOf(vk), vv));
                result.put(String.valueOf(k), copy);
            }
        });
        return result;
    }
}
