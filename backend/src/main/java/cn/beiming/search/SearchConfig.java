package cn.beiming.search;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * 搜索引擎装配。索引目录可配置，不配就用进程独立的临时目录。
 *
 * <p><b>为什么不默认落工作目录</b>：索引是**派生数据**——内容变了会整库重建，
 * 丢了也没关系。而落在一个固定相对路径上，同一台机器跑多个 JVM（测试上下文、
 * 本地起两个实例）就会抢同一把 {@code write.lock}，报
 * {@code LockObtainFailedException: Lock held by this virtual machine}。
 * 每个 JVM 一个临时目录，天然互不干扰，容器重启后第一次搜索自动重建。
 *
 * <p>要持久化就显式配 {@code beiming.search.index-dir}。
 */
@Configuration
public class SearchConfig {

    private static final Logger log = LoggerFactory.getLogger(SearchConfig.class);

    @Bean(destroyMethod = "close")
    public SearchIndex searchIndex(@Value("${beiming.search.index-dir:}") String dir) {
        try {
            Path p;
            if (dir == null || dir.isBlank()) {
                p = Files.createTempDirectory("beiming-search-");
            } else {
                p = Paths.get(dir).toAbsolutePath();
            }
            SearchIndex idx = new SearchIndex(p);
            log.info("搜索索引就绪，目录={} 现有文档={}", p, idx.docCount());
            return idx;
        } catch (IOException e) {
            throw new IllegalStateException("搜索索引初始化失败: " + dir, e);
        }
    }
}
