package cn.beiming.drivemount;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.extension.BeforeAllCallback;
import org.junit.jupiter.api.extension.ExtensionContext;

import java.io.IOException;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;

/**
 * 契约测试用的 rclone rcd 桩。
 *
 * 只实现 drive-mount 真正会打到的那四个 rclone 端点，行为按真实 rclone 的响应形状来
 * （2026-12-26 在本机拿真 rclone 抓的：operations/list 的 list[].{Path,Name,Size,MimeType,IsDir}、
 * operations/about 的 total/used/free、文件服务 GET /[remote:]/path 的 Content-Type/Content-Range）。
 *
 * 用桩而不是真盘：驱动真实盘需要代理和外网，那会让「契约绿不绿」跟网络状况绑在一起。
 * 真盘端到端另在容器里验。
 */
class RcloneStubServer implements BeforeAllCallback {

    static final int PORT = 15572;
    private static HttpServer server;

    /**
     * 被调次数计数（2026-12-26 加）：用来证明「短期缓存确实命中、没有每次都回源」。
     * 不加计数就只能看响应体 cached 字段——那个字段是后端自己说的，证明不了真的省
     * 了远程往返。计数才能断言「列两次同目录，上游只被打了一次」。
     */
    static final java.util.concurrent.atomic.AtomicInteger LIST_CALLS = new java.util.concurrent.atomic.AtomicInteger();
    static final java.util.concurrent.atomic.AtomicInteger ABOUT_CALLS = new java.util.concurrent.atomic.AtomicInteger();

    static void resetCounters() {
        LIST_CALLS.set(0);
        ABOUT_CALLS.set(0);
    }

    /** 2048 字节的假 PNG 内容，末尾 8 字节固定，便于断言 Range 的头尾对得上。 */
    private static final byte[] PNG_BODY = buildBody();

    private static byte[] buildBody() {
        byte[] body = new byte[2048];
        // PNG 魔数，让内容看起来是真的
        byte[] magic = {(byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A};
        System.arraycopy(magic, 0, body, 0, magic.length);
        for (int index = magic.length; index < body.length; index++) {
            body[index] = (byte) (index % 251);
        }
        return body;
    }

    @Override
    public void beforeAll(ExtensionContext context) throws Exception {
        if (server != null) return;
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", PORT), 0);
        server.createContext("/operations/list", this::handleList);
        server.createContext("/operations/about", this::handleAbout);
        server.createContext("/", this::handleFile);
        server.setExecutor(null);
        server.start();
    }

    private void handleList(HttpExchange exchange) throws IOException {
        LIST_CALLS.incrementAndGet();
        if (!authorized(exchange)) {
            writeJson(exchange, 401, "{\"error\":\"unauthorized\"}");
            return;
        }
        String body = readBody(exchange);
        String remote = extractRemote(body);
        if (remote.startsWith("upstream-down")) {
            writeJson(exchange, 500, "{\"error\":\"upstream boom\"}");
            return;
        }
        if (remote.equals("不存在的东西.bin") || remote.endsWith("不存在的东西.bin")) {
            writeJson(exchange, 404, "{\"error\":\"not found\"}");
            return;
        }
        writeJson(exchange, 200, listPayload(remote));
    }

    private void handleAbout(HttpExchange exchange) throws IOException {
        ABOUT_CALLS.incrementAndGet();
        if (!authorized(exchange)) {
            writeJson(exchange, 401, "{\"error\":\"unauthorized\"}");
            return;
        }
        writeJson(exchange, 200, "{\"total\":5368709120,\"used\":2147483648,\"free\":3221225472,\"trashed\":0}");
    }

    /**
     * 认证校验：桩要求与真实 rclone rcd 一致的 Basic 头。
     * 不校验的话，「后端忘了带认证头」这类回归在契约测试里永远发现不了 ——
     * 而真实环境下 rclone 未认证请求跨 host 会直接 403（2026-12-26 实测）。
     */
    private static boolean authorized(HttpExchange exchange) {
        String header = exchange.getRequestHeaders().getFirst("Authorization");
        if (header == null || !header.startsWith("Basic ")) return false;
        String expected = java.util.Base64.getEncoder()
                .encodeToString("beiming:stub-pass".getBytes(StandardCharsets.UTF_8));
        return header.equals("Basic " + expected);
    }

    /**
     * 文件服务。真实 rclone 的 URL 是 GET /[remote:]/<path>，我们对所有非 operations 路径都当文件处理。
     */
    private void handleFile(HttpExchange exchange) throws IOException {
        if (!authorized(exchange)) {
            writeJson(exchange, 401, "{\"error\":\"unauthorized\"}");
            return;
        }
        // getRequestURI().getPath() 是未解码的原始串（中文是 %E4%B8%AD…），
        // 不先解码，"不存在的东西" 这类断言永远匹配不上，会变成「文件明明在却 404」的假象。
        String path = java.net.URLDecoder.decode(exchange.getRequestURI().getPath(), StandardCharsets.UTF_8);
        if (path.contains("不存在的东西")) {
            writeJson(exchange, 404, "{\"error\":\"not found\"}");
            return;
        }
        if (path.contains("upstream-down")) {
            writeJson(exchange, 500, "{\"error\":\"boom\"}");
            return;
        }
        String range = exchange.getRequestHeaders().getFirst("Range");
        exchange.getResponseHeaders().set("Content-Type", "image/png");
        exchange.getResponseHeaders().set("Accept-Ranges", "bytes");
        if (range != null && range.startsWith("bytes=")) {
            String spec = range.substring("bytes=".length());
            String[] bounds = spec.split("-", -1);
            int start = Integer.parseInt(bounds[0]);
            int end = bounds.length > 1 && !bounds[1].isBlank() ? Integer.parseInt(bounds[1]) : PNG_BODY.length - 1;
            end = Math.min(end, PNG_BODY.length - 1);
            int length = end - start + 1;
            exchange.getResponseHeaders().set("Content-Range", "bytes " + start + "-" + end + "/" + PNG_BODY.length);
            exchange.sendResponseHeaders(206, length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(PNG_BODY, start, length);
            }
            return;
        }
        exchange.sendResponseHeaders(200, PNG_BODY.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(PNG_BODY);
        }
    }

    private static String listPayload(String remote) {
        // 根目录：两个目录（其中一个模拟 Personal Vault）+ 两个文件
        if (remote.isEmpty()) {
            return "{\"list\":["
                    + item("图片", "图片", 0, "inode/directory", true) + ","
                    + item("Personal Vault", "Personal Vault", 0, "inode/directory", true) + ","
                    + item("说明.txt", "说明.txt", 120, "text/plain", false) + ","
                    + item("入门.pdf", "入门.pdf", 4096, "application/pdf", false)
                    + "]}";
        }
        // 子目录：一个子目录 + 三个不同大小的文件，供排序断言用
        if (remote.startsWith("图片")) {
            return "{\"list\":["
                    + item("屏幕快照", "图片/屏幕快照", 0, "inode/directory", true) + ","
                    + item("a.png", "图片/a.png", 100, "image/png", false) + ","
                    + item("b.png", "图片/b.png", 2000, "image/png", false) + ","
                    + item("c.png", "图片/c.png", 300, "image/png", false)
                    + "]}";
        }
        return "{\"list\":[]}";
    }

    private static String item(String name, String path, long size, String mime, boolean isDir) {
        return "{\"Path\":\"" + path + "\",\"Name\":\"" + name + "\",\"Size\":" + size
                + ",\"MimeType\":\"" + mime + "\",\"ModTime\":\"2024-01-0" + (isDir ? "1" : "2") + "T00:00:00Z\""
                + ",\"IsDir\":" + isDir + "}";
    }

    private static String readBody(HttpExchange exchange) throws IOException {
        return new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
    }

    /** 从 {"fs":"stubdrive:","remote":"图片"} 里抠 remote，够用即可，不引 JSON 库。 */
    private static String extractRemote(String body) {
        int key = body.indexOf("\"remote\"");
        if (key < 0) return "";
        int quote = body.indexOf('"', body.indexOf(':', key) + 1);
        if (quote < 0) return "";
        StringBuilder value = new StringBuilder();
        for (int index = quote + 1; index < body.length(); index++) {
            char ch = body.charAt(index);
            if (ch == '\\') {
                index++;
                if (index < body.length()) value.append(body.charAt(index));
                continue;
            }
            if (ch == '"') break;
            value.append(ch);
        }
        return value.toString();
    }

    private static void writeJson(HttpExchange exchange, int status, String payload) throws IOException {
        byte[] bytes = payload.getBytes(StandardCharsets.UTF_8);
        exchange.getResponseHeaders().set("Content-Type", "application/json");
        exchange.sendResponseHeaders(status, bytes.length);
        try (OutputStream out = exchange.getResponseBody()) {
            out.write(bytes);
        }
    }
}
