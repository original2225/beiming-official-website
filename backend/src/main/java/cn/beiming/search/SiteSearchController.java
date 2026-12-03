package cn.beiming.search;

import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 全站搜索入口。
 *
 * <p>和 {@code /content/items?keyword=}、{@code /community/posts?keyword=} 那批老接口的关系：
 * 老接口是**各自子串匹配**，一个词得挨个栏目去搜，还搜不到拼音和近形字；
 * 这里是**全站一次查完、按类型分组返回**，底层是 Lucene 的中文单双字 + 拼音索引。
 * 前端搜索页只调这一个接口即可。
 */
@RestController
@RequestMapping("/api/v1/search")
public class SiteSearchController {

    private final SiteSearchService service;

    public SiteSearchController(SiteSearchService service) {
        this.service = service;
    }

    @GetMapping
    public Map<String, Object> search(@RequestParam(name = "q", required = false) String q,
                                      @RequestParam(name = "limit", defaultValue = "10") int limit) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", 0);
        body.put("message", "success");
        body.put("data", service.search(q, limit));
        return body;
    }
}
