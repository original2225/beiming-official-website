package cn.beiming.drivemount;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.servlet.http.HttpServletRequest;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.InputStreamResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * drive-mount 模块 — 把外部网盘（OneDrive 个人盘）以**只读盘位**挂进云盘。
 *
 * 为什么后端不直接调 Microsoft Graph（2026-12-26 实测定的，别再往回改）：
 * Graph 的 refresh_token 属于机密客户端，换 access_token 时必须带 client_secret，
 * 实测报 `AADSTS70002: The provided request must include a 'client_secret' input parameter`。
 * 不注册自有 Azure 应用就永远拿不到这个 secret，写多少刷新代码都会在 1 小时后 401。
 * 而 rclone 的 onedrive backend 自带刷新逻辑（它把 client_secret 编在二进制里），
 * 所以让它常驻成 `rclone rcd`，后端只按路径转发。后端不持有、不存、不刷新任何 token。
 *
 * 由此带来的两条硬约束：
 *   1. 不签发第三方直链。rclone link 只给 1drv.ms 分享短链（实测明确提示
 *      "Don't know how to convert share link to direct link"），甩给浏览器会变成分享页。
 *      所以下载必须走本服务的流式转发，带宽记在本服务账上。
 *   2. 盘位条目没有 resourceId，不进 resource 库、不进 resource_download_records。
 *
 * Personal Vault：微软 Graph 列不出其内容（invalidResourceId: ObjectHandle is Invalid）。
 * 该条目照常返回但标 unsupported=true，前端显示「不支持浏览」——不能让它表现成 404，
 * 否则一次列举失败会把整个盘位打空。
 */
@RestController
@RequestMapping("/api/v1/drive-mounts")
class DriveMountController {

    private final DriveMountProperties properties;
    private final DriveMountAuthProvider auth;
    private final RcloneGateway gateway;

    DriveMountController(DriveMountProperties properties, DriveMountAuthProvider auth, RcloneGateway gateway) {
        this.properties = properties;
        this.auth = auth;
        this.gateway = gateway;
    }

    /** 盘位列表。公开可见的盘位不要求登录；带 token 时额外返回该用户可见的级别。 */
    @GetMapping
    Map<String, Object> mounts(@RequestHeader(value = "Authorization", required = false) String authorization) {
        DriveMountAuthProvider.AuthUser user = auth.resolveOptional(authorization);
        List<Map<String, Object>> items = new ArrayList<>();
        for (DriveMountProperties.MountConfig config : properties.mounts()) {
            if (!config.visibleTo(user)) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("mountId", config.mountId());
            item.put("label", config.label());
            item.put("provider", "ONEDRIVE_PERSONAL");
            item.put("status", gateway.probeStatus(config));
            item.put("readOnly", true);
            item.put("visibility", config.visibility());
            item.put("rootLabel", config.label());
            item.put("lastCheckedAt", gateway.lastCheckedAt(config));
            items.add(item);
        }
        return ok(Map.of("items", items));
    }

    @GetMapping("/{mountId}/quota")
    Map<String, Object> quota(@RequestHeader(value = "Authorization", required = false) String authorization,
                              @PathVariable String mountId,
                              @RequestParam(required = false) String refresh) {
        DriveMountProperties.MountConfig config = requireVisibleMount(mountId, authorization);
        return ok(gateway.quota(config, "true".equalsIgnoreCase(refresh)));
    }

    @GetMapping("/{mountId}/entries")
    Map<String, Object> entries(@RequestHeader(value = "Authorization", required = false) String authorization,
                                @PathVariable String mountId,
                                @RequestParam(required = false) String path,
                                @RequestParam(required = false) String sort,
                                @RequestParam(required = false) String refresh) {
        DriveMountProperties.MountConfig config = requireVisibleMount(mountId, authorization);
        String normalized = DrivePaths.normalizeBrowsePath(path);
        String sortKey = DrivePaths.normalizeSort(sort);
        boolean forceRefresh = "true".equalsIgnoreCase(refresh);
        return ok(gateway.entries(config, normalized, sortKey, forceRefresh));
    }

    /**
     * 文件内容流。支持 Range（视频拖进度、断点续传）。
     *
     * 用 ResponseEntity + InputStreamResource 而不是自己写 response：Spring 会把 Range
     * 交给我们判（我们转发上游的 206 和 Content-Range），不要二次切片——上游 rclone 已经
     * 按 Range 返回 206 了，这里再筐一次就会变成「206 里再切一段」的错位。
     */
    @GetMapping("/{mountId}/content")
    ResponseEntity<InputStreamResource> content(@RequestHeader(value = "Authorization", required = false) String authorization,
                                                @RequestHeader(value = "Range", required = false) String range,
                                                @PathVariable String mountId,
                                                @RequestParam(required = false) String path) {
        DriveMountProperties.MountConfig config = requireVisibleMount(mountId, authorization);
        // path 用 required=false + 手动判：默认的 MissingServletRequestParameterException 会被
        // 兜底 Exception 处理器接住变成 500，而契约要求这里是 400/43801，前端要靠它区分「参数错」和「服务炸」。
        String normalized = DrivePaths.normalizeFilePath(path);
        return gateway.content(config, normalized, range);
    }

    private DriveMountProperties.MountConfig requireVisibleMount(String mountId, String authorization) {
        DriveMountProperties.MountConfig config = properties.find(mountId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, 43800, "drive mount not found"));
        if (!config.enabled()) {
            throw new ApiException(HttpStatus.CONFLICT, 43811, "drive mount disabled");
        }
        DriveMountAuthProvider.AuthUser user = auth.resolveOptional(authorization);
        if (!config.visibleTo(user)) {
            // 不可见与不存在给同一个码：盘位列表本身就是按可见性过滤的，泄漏「存在但你没权限」没有必要。
            throw new ApiException(HttpStatus.NOT_FOUND, 43800, "drive mount not found");
        }
        return config;
    }

    private static Map<String, Object> ok(Object data) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", 0);
        body.put("message", "success");
        body.put("data", data);
        body.put("requestId", DriveRequestContext.requestId());
        return body;
    }
}

/**
 * 盘位配置。读环境变量，不写死账号。
 *
 * `mounts` 里每一项是一块盘；`root` 是挂进云盘的子目录（空 = 整个盘根）。
 * 换账号只改这几行环境变量，不动代码——这是「先拿我的盘做测试、最终不是用我的」能成立的前提。
 */
@org.springframework.stereotype.Component
class DriveMountProperties {

    private final List<MountConfig> mounts;
    private final String rcloneBaseUrl;
    private final String rcloneRemote;
    private final String rcloneUser;
    private final String rclonePassword;

    DriveMountProperties(@Value("${drive-mount.rclone.base-url:http://127.0.0.1:5572}") String rcloneBaseUrl,
                         @Value("${drive-mount.rclone.remote:onedrive}") String rcloneRemote,
                         @Value("${drive-mount.rclone.user:}") String rcloneUser,
                         @Value("${drive-mount.rclone.password:}") String rclonePassword,
                         @Value("${drive-mount.remotes:}") String remotes) {
        this.rcloneBaseUrl = trimTrailingSlash(rcloneBaseUrl);
        this.rcloneRemote = rcloneRemote;
        this.rcloneUser = rcloneUser;
        this.rclonePassword = rclonePassword;
        this.mounts = parseMounts(remotes);
    }

    /**
     * 形如 `mountId|label|visibility|root;mountId2|label2|visibility2|root2`。
     * 不配时给一条默认盘位（个人盘、公开只读），让首次联调不用先设环境变量。
     */
    private static List<MountConfig> parseMounts(String raw) {
        if (raw == null || raw.isBlank()) {
            return List.of(new MountConfig("onedrive", "OneDrive", "PUBLIC", "", true));
        }
        List<MountConfig> parsed = new ArrayList<>();
        for (String chunk : raw.split(";")) {
            if (chunk.isBlank()) continue;
            String[] parts = chunk.split("\\|", -1);
            String mountId = parts[0].trim();
            if (mountId.isEmpty()) continue;
            String label = parts.length > 1 && !parts[1].isBlank() ? parts[1].trim() : mountId;
            String visibility = parts.length > 2 && !parts[2].isBlank() ? parts[2].trim().toUpperCase() : "PUBLIC";
            String root = parts.length > 3 ? parts[3].trim() : "";
            parsed.add(new MountConfig(mountId, label, visibility, root, true));
        }
        return parsed.isEmpty() ? List.of(new MountConfig("onedrive", "OneDrive", "PUBLIC", "", true)) : List.copyOf(parsed);
    }

    private static String trimTrailingSlash(String value) {
        String v = value == null ? "" : value.trim();
        return v.endsWith("/") ? v.substring(0, v.length() - 1) : v;
    }

    List<MountConfig> mounts() {
        return mounts;
    }

    Optional<MountConfig> find(String mountId) {
        return mounts.stream().filter(m -> m.mountId().equals(mountId)).findFirst();
    }

    String rcloneBaseUrl() {
        return rcloneBaseUrl;
    }

    String rcloneRemote() {
        return rcloneRemote;
    }

    String rcloneUser() {
        return rcloneUser;
    }

    String rclonePassword() {
        return rclonePassword;
    }

    /** 一块盘的不可变配置。 */
    record MountConfig(String mountId, String label, String visibility, String root, boolean enabled) {

        /** 该盘位对当前访问者是否可见。匿名访问者只看得到 PUBLIC。 */
        boolean visibleTo(DriveMountAuthProvider.AuthUser user) {
            if ("PUBLIC".equals(visibility)) return true;
            if (user == null || !user.authenticated()) return false;
            if ("AUTHENTICATED".equals(visibility)) return true;
            if ("MEMBER_ONLY".equals(visibility)) {
                return "ACTIVE".equals(user.memberStatus()) || "INACTIVE".equals(user.memberStatus());
            }
            // 未知可见性按最严处理，别因为拼错一个词就把私盘公开出去。
            return false;
        }

        /** 盘位根与访问路径拼成 rclone 的远端相对路径。 */
        String remotePath(String relative) {
            if (root == null || root.isBlank()) return relative;
            if (relative == null || relative.isBlank()) return root;
            return root + "/" + relative;
        }
    }
}

/**
 * rclone rcd 的转发客户端。所有上游细节都收在这里，控制器只认「拿到什么」。
 *
 * 错误映射按 api-reference 的 drive-mount 章节：上游连不上=502/46830，超时=504/46831，
 * 凭据失效（401/403）=502/46832，路径不存在=404/43802。
 */
@org.springframework.stereotype.Component
class RcloneGateway {

    private static final Logger LOG = LoggerFactory.getLogger(RcloneGateway.class);

    private final DriveMountProperties properties;
    private final ObjectMapper objectMapper;
    private final HttpClient client;
    private final Map<String, Instant> lastChecked = new java.util.concurrent.ConcurrentHashMap<>();
    /**
     * 目录/配额的短期缓存（2026-12-26 加，用户实测「读取有点慢」）。
     *
     * <p>为什么要缓存：一次 `entries` 要打 rclone → Microsoft Graph 一个往返，
     * 本机实测 1.0–1.6 秒（operations/list 三次 1622/1026/1012ms），`quota` 约 1.0 秒
     * （operations/about 964/1002/971ms），而前端每进一个目录都会**同时**打这两个。
     * 反复在同一个目录里点来点去（换排序、看预览、后退前进）每次都白白等两秒。
     *
     * <p>几条边界，改这里前先看：
     * <ul>
     *   <li>**只缓存成功结果** —— 上游 502/504/404 不缓存，否则一次抖动会被固化半分钟，
     *       用户越刷越不对。</li>
     *   <li>**缓存的是未排序的原始条目**（按 mountId+路径 归键），排序在缓存之后做，
     *       所以换 sort 不会重新回源。</li>
     *   <li>**只活在进程内**，重启即清；`GET /`（盘位列表）与 `probeStatus` 不走缓存，
     *       保持每次实时 —— 换账户这类运维动作要立刻看到结果。</li>
     *   <li>TTL 30 秒是「人点来点去不会等第二次」和「远端改了文件不会太久看不见」的折中；
     *       要立刻看到远端变化就用 `refresh=true`（前端刷新按钮）。</li>
     * </ul>
     */
    private static final Duration ENTRY_TTL = Duration.ofSeconds(30);
    private final Map<String, CacheSlot> entryCache = new java.util.concurrent.ConcurrentHashMap<>();
    private final Map<String, CacheSlot> quotaCache = new java.util.concurrent.ConcurrentHashMap<>();

    /** 一条缓存槽：值 + 写入时刻。值是不可变的条目列表，取出后由调用方按 sort 排。 */
    private record CacheSlot(List<Map<String, Object>> entries, Map<String, Object> quota, Instant cachedAt) { }

    /** rclone rcd 的 Basic 认证头；未配凭据时为 null。 */
    private final String rcloneAuthHeader;

    RcloneGateway(DriveMountProperties properties, ObjectMapper objectMapper) {
        this.properties = properties;
        this.objectMapper = objectMapper;
        this.rcloneAuthHeader = buildAuthHeader(properties.rcloneUser(), properties.rclonePassword());
        this.client = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .followRedirects(HttpClient.Redirect.NORMAL)
                .build();
    }

    /**
     * 为什么要 Basic 认证，而不是裸跑 --rc-no-auth（2026-12-26 实测）：
     * rclone rcd 对**未认证**请求会校验 Host 头，只接受 localhost/127.0.0.1 ——
     * 后端跑在容器里访问 host.docker.internal:5572 时直接 403。带上认证的请求
     * 不受这条限制。顺带这也是生产该有的样子：rc 口能列你的整个盘，不能裸奔。
     */
    private static String buildAuthHeader(String user, String password) {
        if (user == null || user.isBlank()) return null;
        String raw = user + ":" + (password == null ? "" : password);
        return "Basic " + java.util.Base64.getEncoder()
                .encodeToString(raw.getBytes(StandardCharsets.UTF_8));
    }

    private void applyAuth(HttpRequest.Builder builder) {
        if (rcloneAuthHeader != null) builder.header("Authorization", rcloneAuthHeader);
    }

    String lastCheckedAt(DriveMountProperties.MountConfig config) {
        Instant at = lastChecked.get(config.mountId());
        return at == null ? null : at.toString();
    }

    /** 只探活：列一次盘位根。上游任何失败都收敛成 UNAVAILABLE，不在这里抛。 */
    String probeStatus(DriveMountProperties.MountConfig config) {
        try {
            listRemote(config, config.remotePath(""));
            return "ACTIVE";
        } catch (RuntimeException exception) {
            LOG.warn("drive-mount {} probe failed: {}", config.mountId(), exception.getMessage());
            return "UNAVAILABLE";
        }
    }

    Map<String, Object> quota(DriveMountProperties.MountConfig config) {
        return quota(config, false);
    }

    Map<String, Object> quota(DriveMountProperties.MountConfig config, boolean forceRefresh) {
        CacheSlot slot = forceRefresh ? null : liveSlot(quotaCache, config.mountId());
        if (slot != null && slot.quota() != null) {
            Map<String, Object> cachedBody = new LinkedHashMap<>(slot.quota());
            cachedBody.put("cached", true);
            cachedBody.put("cachedAt", slot.cachedAt().toString());
            return cachedBody;
        }
        Map<String, Object> fresh = fetchQuota(config);
        quotaCache.put(config.mountId(), new CacheSlot(null, Map.copyOf(fresh), Instant.now()));
        Map<String, Object> body = new LinkedHashMap<>(fresh);
        body.put("cached", false);
        body.put("cachedAt", null);
        return body;
    }

    private Map<String, Object> fetchQuota(DriveMountProperties.MountConfig config) {
        // rclone 的 /operations/* 一律是 POST + JSON 体，GET 会落到 rc 路由的 404
        // （实测：GET /operations/about?fs=… 回 404，被映射成 43802「路径不存在」）。
        String endpoint = properties.rcloneBaseUrl() + "/operations/about";
        String payload = "{\"fs\":" + json(properties.rcloneRemote() + ":") + "}";
        HttpRequest.Builder aboutBuilder = HttpRequest.newBuilder(URI.create(endpoint))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(payload, StandardCharsets.UTF_8));
        applyAuth(aboutBuilder);
        JsonNode node = sendJson(aboutBuilder, Duration.ofSeconds(30));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mountId", config.mountId());
        // 上游可能不给 total/free（部分盘不报配额），缺就 null，不要 0——0 会被前端画成「已满」。
        body.put("totalBytes", node.hasNonNull("total") ? node.get("total").asLong() : null);
        body.put("usedBytes", node.hasNonNull("used") ? node.get("used").asLong() : null);
        body.put("freeBytes", node.hasNonNull("free") ? node.get("free").asLong() : null);
        body.put("checkedAt", Instant.now().toString());
        lastChecked.put(config.mountId(), Instant.now());
        return body;
    }

    Map<String, Object> entries(DriveMountProperties.MountConfig config,
                                String relativePath,
                                String sortKey) {
        return entries(config, relativePath, sortKey, false);
    }

    Map<String, Object> entries(DriveMountProperties.MountConfig config,
                                String relativePath,
                                String sortKey,
                                boolean forceRefresh) {
        String key = cacheKey(config.mountId(), relativePath);
        CacheSlot slot = forceRefresh ? null : liveSlot(entryCache, key);
        boolean cached = slot != null;
        if (slot == null) {
            // 只有成功的结果才放进缓存（listRemote 失败会抛异常，走不到 put）。
            // 拷贝一层：后续 sort 会就地重排，别把缓存里的列表搅乱。
            List<Map<String, Object>> fresh = listRemote(config, config.remotePath(relativePath));
            slot = new CacheSlot(List.copyOf(fresh), null, Instant.now());
            entryCache.put(key, slot);
        }
        List<Map<String, Object>> entries = new ArrayList<>(slot.entries());
        entries.sort(comparatorFor(sortKey));
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("mountId", config.mountId());
        body.put("path", relativePath);
        body.put("parentPath", parentOf(relativePath));
        body.put("entries", entries);
        // 目前不分页（单目录条目数受上游限制），字段先留着，前端据此决定要不要提示「还有更多」。
        body.put("truncated", false);
        body.put("cached", cached);
        body.put("cachedAt", cached ? slot.cachedAt().toString() : null);
        lastChecked.put(config.mountId(), Instant.now());
        return body;
    }

    private static String cacheKey(String mountId, String relativePath) {
        return mountId + "\u0000" + (relativePath == null ? "" : relativePath);
    }

    private CacheSlot liveSlot(Map<String, CacheSlot> cache, String key) {
        CacheSlot slot = cache.get(key);
        if (slot == null) return null;
        if (Duration.between(slot.cachedAt(), Instant.now()).compareTo(ENTRY_TTL) > 0) {
            cache.remove(key, slot);
            return null;
        }
        return slot;
    }

    /**
     * 列举一个远端目录。Personal Vault 这类列不出来的目录**不抛异常**，
     * 而是原样返回一个 unsupported 条目——见类注释里那条教训。
     */
    private List<Map<String, Object>> listRemote(DriveMountProperties.MountConfig config, String remotePath) {
        String endpoint = properties.rcloneBaseUrl() + "/operations/list";
        String body = "{\"fs\":" + json(properties.rcloneRemote() + ":")
                + ",\"remote\":" + json(remotePath)
                + ",\"_async\":false}";
        HttpRequest.Builder listBuilder = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(Duration.ofSeconds(30))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(body, StandardCharsets.UTF_8));
        applyAuth(listBuilder);
        HttpRequest request = listBuilder.build();
        JsonNode node = sendJson(request, Duration.ofSeconds(30));
        List<Map<String, Object>> result = new ArrayList<>();
        JsonNode list = node.get("list");
        if (list == null || !list.isArray()) return result;
        for (JsonNode item : list) {
            result.add(toEntry(item));
        }
        // rclone 会把列不出的子项以 error 形式丢掉整次调用；这里保险起见再兜一层：
        // 如果整次列举本身报错，上层会收到 502，不会静默返回空列表（空列表看起来像「目录是空的」）。
        return result;
    }

    private Map<String, Object> toEntry(JsonNode item) {
        Map<String, Object> entry = new LinkedHashMap<>();
        String name = item.path("Name").asText("");
        entry.put("name", name);
        entry.put("path", item.path("Path").asText(""));
        boolean isDir = item.path("IsDir").asBoolean(false);
        entry.put("isDir", isDir);
        entry.put("sizeBytes", item.path("Size").asLong(0));
        entry.put("mimeType", item.path("MimeType").asText(null));
        entry.put("modifiedAt", item.path("ModTime").asText(null));
        entry.put("childCount", null);
        // 个人保管库：微软 Graph 无法列举，界面上要显式说「不支持」，不能让用户以为是空的。
        entry.put("unsupported", isDir && "Personal Vault".equalsIgnoreCase(name));
        return entry;
    }

    /**
     * 转发文件内容。Range 透传给上游，上游回 206 时我们把 206 和 Content-Range 一起带回去。
     *
     * timeout 设为 0（不限）：流式下载一个大文件本来就要很久，用固定超时会在中途掐断。
     * 真正的保护交给上游和浏览器（用户取消 = 连接断）。
     */
    ResponseEntity<InputStreamResource> content(DriveMountProperties.MountConfig config,
                                                String relativePath,
                                                String range) {
        String remote = config.remotePath(relativePath);
        // rclone 的文件服务路径是 /[remote:]/<path>，方括号和冒号都是 URI 保留字符，
        // 直接 new URI(...) 会抛 URISyntaxException（实测过）。必须整段百分号编码：
        // [ -> %5B, ] -> %5D, : -> %3A。路径本身只编一次，别二次编码。
        String endpoint = properties.rcloneBaseUrl()
                + "/%5B" + encodePath(properties.rcloneRemote() + ":") + "%5D/"
                + encodePath(remote);
        HttpRequest.Builder builder = HttpRequest.newBuilder(URI.create(endpoint))
                .timeout(Duration.ofHours(6))
                .GET();
        applyAuth(builder);
        if (range != null && !range.isBlank()) builder.header("Range", range);
        HttpResponse<InputStream> response;
        try {
            response = client.send(builder.build(), HttpResponse.BodyHandlers.ofInputStream());
        } catch (java.net.http.HttpTimeoutException timeout) {
            throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, 46831, "drive mount upstream timeout");
        } catch (IOException io) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream unavailable");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream interrupted");
        }
        int status = response.statusCode();
        if (status == 404) {
            drain(response);
            throw new ApiException(HttpStatus.NOT_FOUND, 43802, "path not found");
        }
        if (status == 401 || status == 403) {
            drain(response);
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46832, "drive mount credentials invalid");
        }
        if (status >= 500) {
            drain(response);
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream error");
        }
        HttpHeaders headers = new HttpHeaders();
        response.headers().firstValue("Content-Type").ifPresent(value -> headers.set(HttpHeaders.CONTENT_TYPE, value));
        response.headers().firstValue("Content-Length").ifPresent(value -> headers.set(HttpHeaders.CONTENT_LENGTH, value));
        response.headers().firstValue("Content-Range").ifPresent(value -> headers.set(HttpHeaders.CONTENT_RANGE, value));
        response.headers().firstValue("Accept-Ranges").ifPresent(value -> headers.set(HttpHeaders.ACCEPT_RANGES, value));
        headers.set(HttpHeaders.CONTENT_DISPOSITION, contentDisposition(fileNameOf(relativePath)));
        HttpStatus resolved = status == 206 ? HttpStatus.PARTIAL_CONTENT : HttpStatus.OK;
        lastChecked.put(config.mountId(), Instant.now());
        return new ResponseEntity<>(new InputStreamResource(response.body()), headers, resolved);
    }

    /** RFC 5987：中文文件名必须用 filename*，只用 filename 会被浏览器按 latin-1 解成乱码。 */
    private static String contentDisposition(String fileName) {
        String fallback = fileName.replaceAll("[^\\x20-\\x7e]", "_").replace("\"", "'");
        String encoded = URLEncoder.encode(fileName, StandardCharsets.UTF_8).replace("+", "%20");
        return "attachment; filename=\"" + fallback + "\"; filename*=UTF-8''" + encoded;
    }

    private static String fileNameOf(String relativePath) {
        int slash = relativePath.lastIndexOf('/');
        return slash < 0 ? relativePath : relativePath.substring(slash + 1);
    }

    private JsonNode sendJson(HttpRequest.Builder builder, Duration timeout) {
        return sendJson(builder.timeout(timeout).build(), timeout);
    }

    private JsonNode sendJson(HttpRequest request, Duration timeout) {
        HttpResponse<String> response;
        try {
            response = client.send(request, HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8));
        } catch (java.net.http.HttpTimeoutException timeoutException) {
            throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, 46831, "drive mount upstream timeout");
        } catch (IOException io) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream unavailable");
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream interrupted");
        }
        int status = response.statusCode();
        if (status == 404) {
            throw new ApiException(HttpStatus.NOT_FOUND, 43802, "path not found");
        }
        if (status == 401 || status == 403) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46832, "drive mount credentials invalid");
        }
        if (status >= 400) {
            LOG.warn("drive-mount upstream {} -> {}", request.uri(), status);
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream error");
        }
        try {
            return objectMapper.readTree(response.body());
        } catch (IOException badJson) {
            throw new ApiException(HttpStatus.BAD_GATEWAY, 46830, "drive mount upstream malformed response");
        }
    }

    private static void drain(HttpResponse<InputStream> response) {
        try (InputStream body = response.body()) {
            body.readNBytes(1024);
        } catch (IOException ignored) {
            // 只为放掉连接，读失败没有额外信息。
        }
    }

    private static Comparator<Map<String, Object>> comparatorFor(String sortKey) {
        Comparator<Map<String, Object>> byName = Comparator.comparing(
                m -> String.valueOf(m.get("name")), String.CASE_INSENSITIVE_ORDER);
        // 目录永远排前面：文件管理器里混排会让人找不到入口。
        Comparator<Map<String, Object>> dirsFirst = Comparator.comparing(
                m -> !Boolean.TRUE.equals(m.get("isDir")));
        Comparator<Map<String, Object>> base = switch (sortKey) {
            case "name_desc" -> byName.reversed();
            case "size_asc" -> Comparator.comparingLong(m -> ((Number) m.get("sizeBytes")).longValue());
            case "size_desc" -> Comparator.comparingLong((Map<String, Object> m) -> ((Number) m.get("sizeBytes")).longValue()).reversed();
            case "modified_asc" -> Comparator.comparing(m -> String.valueOf(m.get("modifiedAt")));
            case "modified_desc" -> Comparator.comparing((Map<String, Object> m) -> String.valueOf(m.get("modifiedAt"))).reversed();
            default -> byName;
        };
        return dirsFirst.thenComparing(base);
    }

    private static String parentOf(String path) {
        if (path == null || path.isBlank()) return null;
        int slash = path.lastIndexOf('/');
        return slash < 0 ? "" : path.substring(0, slash);
    }

    private String json(Object value) {
        try {
            return objectMapper.writeValueAsString(value);
        } catch (IOException exception) {
            throw new IllegalStateException("failed to serialize drive-mount request", exception);
        }
    }

    private static String encode(String value) {
        return URLEncoder.encode(value, StandardCharsets.UTF_8).replace("+", "%20");
    }

    /** 按段编码，保留 `/` 作为分隔符（整串编码会把路径拍成一个文件名）。 */
    private static String encodePath(String path) {
        StringBuilder builder = new StringBuilder();
        String[] segments = path.split("/", -1);
        for (int index = 0; index < segments.length; index++) {
            if (index > 0) builder.append('/');
            builder.append(encode(segments[index]));
        }
        return builder.toString();
    }
}

/**
 * 路径与排序参数校验。单独拎出来是因为它是安全边界：
 * 盘位根本身在外网，任何能拼进 URL 的输入都必须先过这里。
 */
final class DrivePaths {

    private DrivePaths() {
    }

    /** 浏览路径：允许空（根）。 */
    static String normalizeBrowsePath(String raw) {
        if (raw == null || raw.isBlank()) return "";
        return normalizeFilePath(raw);
    }

    /**
     * 文件路径：不允许空（空 = 目录，不是文件）。
     * 拒绝顺序很重要——先看有没有穿越段，再看是不是绝对路径，最后才 normalize，否则
     * `a/../../b` 会被 normalize 成 `../b` 之后「看起来」合法。
     *
     * 控制字符与长度限制照 2026-12-01 beiming-drive 那条自查结论补的：脏名字会一路带到
     * Content-Disposition 头和日志里，控制字符能把日志行切断；超长路径会让上游 400，
     * 报出来的错又跟真正的原因（名字太长）对不上。
     */
    static String normalizeFilePath(String raw) {
        if (raw == null) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "path is required");
        String value = raw.trim();
        if (value.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "path is required");
        if (value.length() > 1024) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "path too long");
        if (value.indexOf('\\') >= 0) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "backslash not allowed");
        if (value.startsWith("/")) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "absolute path not allowed");
        if (value.contains(":")) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "drive letter not allowed");
        for (int index = 0; index < value.length(); index++) {
            char ch = value.charAt(index);
            // 控制字符（含 \0、\r、\n、\t）一律拒绝：它们会污染 Content-Disposition 和日志。
            if (ch < 0x20 || ch == 0x7F) {
                throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "control character not allowed");
            }
        }
        List<String> stack = new ArrayList<>();
        for (String segment : value.split("/")) {
            if (segment.isEmpty() || ".".equals(segment)) continue;
            if ("..".equals(segment)) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "path traversal not allowed");
            stack.add(segment);
        }
        if (stack.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, 43801, "path is required");
        return String.join("/", stack);
    }

    static String normalizeSort(String raw) {
        if (raw == null || raw.isBlank()) return "name_asc";
        String value = raw.trim();
        return switch (value) {
            case "name_asc", "name_desc", "size_asc", "size_desc", "modified_asc", "modified_desc" -> value;
            default -> throw new ApiException(HttpStatus.BAD_REQUEST, 40003, "invalid sort");
        };
    }
}

/**
 * 认证上下文。和 resource 模块同款：真实 ses_ token 走会话解析，桩 token 用于契约测试。
 *
 * 单独一份而不是复用 resource 的：两个模块各管自己的依赖边界（api-reference 里每个模块
 * 都写明「不得直接读取其他模块数据库」），共享一个 provider 会让耦合悄悄长起来。
 */
@org.springframework.stereotype.Component
class DriveMountAuthProvider {

    private final org.springframework.beans.factory.ObjectProvider<cn.beiming.core.AuthSessionResolver> sessionResolver;

    DriveMountAuthProvider(org.springframework.beans.factory.ObjectProvider<cn.beiming.core.AuthSessionResolver> sessionResolver) {
        this.sessionResolver = sessionResolver;
    }

    /** 匿名也合法（公开盘位）。返回 null 表示未登录。 */
    AuthUser resolveOptional(String authorization) {
        if (authorization == null || authorization.isBlank()) return null;
        String token = authorization.replace("Bearer ", "").trim();
        if (token.isEmpty()) return null;
        return switch (token) {
            case "auth-unavailable-token" -> throw new ApiException(HttpStatus.BAD_GATEWAY, 46600, "auth unavailable");
            case "auth-timeout-token" -> throw new ApiException(HttpStatus.GATEWAY_TIMEOUT, 46601, "auth timeout");
            case "auth-bad-token" -> throw new ApiException(HttpStatus.BAD_GATEWAY, 46602, "auth incompatible");
            case "member-token" -> new AuthUser("member", "USER", "ACTIVE", true);
            case "inactive-member-token" -> new AuthUser("inactive", "USER", "INACTIVE", true);
            case "suspended-member-token" -> new AuthUser("suspended", "USER", "SUSPENDED", true);
            case "profile-unavailable-token" -> new AuthUser("profile-unavailable", "USER", "PROFILE_UNAVAILABLE", true);
            case "profile-timeout-token" -> new AuthUser("profile-timeout", "USER", "PROFILE_TIMEOUT", true);
            case "profile-bad-token" -> new AuthUser("profile-bad", "USER", "PROFILE_BAD", true);
            case "user-token" -> new AuthUser("user", "USER", null, true);
            default -> resolveRealSession(token);
        };
    }

    private AuthUser resolveRealSession(String token) {
        if (sessionResolver != null) {
            cn.beiming.core.AuthSessionResolver resolver = sessionResolver.getIfAvailable();
            if (resolver != null) {
                cn.beiming.core.AuthSessionResolver.ResolvedSession resolved = resolver.resolve("Bearer " + token);
                if (resolved != null) {
                    return new AuthUser(resolved.userId(), resolved.role(), "ACTIVE", true);
                }
            }
        }
        // 认不出来就当未登录：盘位是只读的，误判成登录比误判成匿名危险。
        return null;
    }

    record AuthUser(String userId, String role, String memberStatus, boolean authenticated) {
    }
}

/** 请求号。和站内其它模块一致：优先取网关透传的 X-Request-Id。 */
final class DriveRequestContext {

    private DriveRequestContext() {
    }

    static String requestId() {
        org.springframework.web.context.request.ServletRequestAttributes attrs =
                (org.springframework.web.context.request.ServletRequestAttributes)
                        org.springframework.web.context.request.RequestContextHolder.getRequestAttributes();
        if (attrs == null) return "req_unknown";
        Object value = attrs.getRequest().getAttribute("requestId");
        return value == null ? "req_unknown" : value.toString();
    }
}

@org.springframework.stereotype.Component
class DriveRequestIdFilter extends org.springframework.web.filter.OncePerRequestFilter {

    @Override
    protected void doFilterInternal(HttpServletRequest request,
                                    jakarta.servlet.http.HttpServletResponse response,
                                    jakarta.servlet.FilterChain filterChain)
            throws jakarta.servlet.ServletException, IOException {
        String requestId = Optional.ofNullable(request.getHeader("X-Request-Id"))
                .filter(value -> !value.isBlank())
                .orElse("req_" + java.util.UUID.randomUUID());
        request.setAttribute("requestId", requestId);
        response.setHeader("X-Request-Id", requestId);
        filterChain.doFilter(request, response);
    }
}

@RestControllerAdvice(basePackageClasses = DriveMountController.class)
class DriveMountExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(DriveMountExceptionHandler.class);

    @ExceptionHandler(ApiException.class)
    ResponseEntity<Map<String, Object>> api(ApiException exception, HttpServletRequest request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", exception.code);
        body.put("message", exception.getMessage());
        body.put("data", null);
        body.put("requestId", request.getAttribute("requestId"));
        return ResponseEntity.status(exception.status).body(body);
    }

    @ExceptionHandler(Exception.class)
    ResponseEntity<Map<String, Object>> fallback(Exception exception, HttpServletRequest request) {
        // 兜底必须打日志，否则线上只剩一个 500 没有线索。
        LOG.error("drive-mount internal error requestId={} {} {}",
                request.getAttribute("requestId"), request.getMethod(), request.getRequestURI(), exception);
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("code", 51800);
        body.put("message", "drive mount internal error");
        body.put("data", null);
        body.put("requestId", request.getAttribute("requestId"));
        return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(body);
    }
}

class ApiException extends RuntimeException {
    final HttpStatus status;
    final int code;

    ApiException(HttpStatus status, int code, String message) {
        super(message);
        this.status = status;
        this.code = code;
    }
}
