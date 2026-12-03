package cn.beiming.community;

import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Map;

/**
 * 把社区帖子库的「可检索快照」暴露给 search 包。同 {@code ContentSearchDocExporter}。
 */
@Component
public class CommunitySearchDocExporter {

    private final CommunityStore store;

    public CommunitySearchDocExporter(CommunityStore store) {
        this.store = store;
    }

    public List<Map<String, Object>> exportDocs() {
        return store.indexDocs();
    }
}
