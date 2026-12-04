package cn.beiming.core;

import java.util.List;
import java.util.Map;

/**
 * 在线地图整包快照的存取契约。
 *
 * <p>online-map 模块自己的契约测试禁止源码出现 {@code Repository} / {@code JdbcTemplate} 这类词
 * （它不该直接碰数据库），所以存取实现放在 persistence 层，模块只认这个接口。
 * 没有数据库上下文时 {@link #enabled()} 为 false，模块退回纯内存。
 */
public interface OnlineMapSnapshotStore {

    boolean enabled();

    /** 读快照；没有行返回 null。读坏抛异常，由调用方清空后退回 seed。 */
    Map<String, Object> load();

    void save(Map<String, Object> payload);

    /** 把快照里的数组还原成实体列表。 */
    <T> List<T> list(Map<String, Object> payload, String key, Class<T> type);

    /** 快照里的 Map&lt;String, Map&lt;String, Object&gt;&gt;（healthSnapshots 这类）。 */
    Map<String, Map<String, Object>> mapOfMaps(Map<String, Object> payload, String key);
}
