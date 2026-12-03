package cn.beiming.community;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.nio.file.StandardOpenOption;
import java.util.Locale;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * 社区附件的落盘与读取。
 *
 * <p>和头像那套（{@code AvatarStorage}）同一路子，但有三点必须不同：
 *
 * <ol>
 *   <li><b>流式写盘</b>。头像业务上限 2 MB，{@code getBytes()} 读进内存无所谓；
 *       视频单文件上限 200 MB，读进内存会让一次上传吃掉几百 MB 堆，几个并发就 OOM。
 *       这里用 {@code transferTo} 边读边写，同时累计字节数用于配额。</li>
 *   <li><b>文件名带 uuid 前缀</b>，不带 userId。userId 是 {@code usr_xxx} 形式，
 *       放进 URL 等于把内部主键贴到公网上；而且附件是免鉴权读取的。</li>
 *   <li><b>按魔术字节判型</b>，不信 Content-Type —— 浏览器和 curl 都能随便填，
 *       放 svg/html 进来就是给自己开一个 XSS 面。</li>
 * </ol>
 */
class CommunityMediaStorage {

    /** 图片：5 MB。截图、表情包够用，再大就该压缩了。 */
    static final long MAX_IMAGE_BYTES = 5L * 1024 * 1024;

    /** 视频单文件：200 MB —— 和每日配额同值，即单个文件最大也只能顶满一天额度。 */
    static final long MAX_VIDEO_BYTES = 200L * 1024 * 1024;

    /** 每日视频配额：一个人一天最多传 200 MB。 */
    static final long DAILY_VIDEO_QUOTA = 200L * 1024 * 1024;

    /**
     * 读取白名单。{@code cm-} 前缀 + 字母数字点下划线横线。
     *
     * <p>防路径穿越不靠过滤 {@code ..}，靠这条正则直接卡死：不匹配就是 404。
     */
    private static final Pattern FILE_NAME =
            Pattern.compile("^cm-[A-Za-z0-9._-]+\\.(png|jpg|jpeg|gif|webp|mp4|webm|mov)$");

    /** 判型只看头部这么多字节，再多就是浪费。 */
    private static final int SNIFF_BYTES = 32;

    private final Path directory;

    CommunityMediaStorage(
            @org.springframework.beans.factory.annotation.Value(
                    "${beiming.community.media-dir:./data/community-media}") String directory) {
        this.directory = Paths.get(directory).toAbsolutePath().normalize();
    }

    /** 附件种类。配额只对 VIDEO 生效。 */
    enum Kind { IMAGE, VIDEO }

    /** 判型结果：扩展名 + 声称的 MIME。 */
    record Sniff(String extension, String mimeType, Kind kind) {}

    /**
     * 按魔术字节判型。认不出返回 {@code empty} —— 调用方回 400，不要「猜一个」。
     */
    static Optional<Sniff> sniff(byte[] head) {
        if (head == null) return Optional.empty();

        // PNG: 89 50 4E 47 0D 0A 1A 0A
        if (head.length >= 8
                && (head[0] & 0xFF) == 0x89 && head[1] == 'P' && head[2] == 'N' && head[3] == 'G'
                && head[4] == 0x0D && head[5] == 0x0A && head[6] == 0x1A && head[7] == 0x0A) {
            return Optional.of(new Sniff("png", "image/png", Kind.IMAGE));
        }
        // JPEG: FF D8 FF
        if (head.length >= 3 && (head[0] & 0xFF) == 0xFF && (head[1] & 0xFF) == 0xD8
                && (head[2] & 0xFF) == 0xFF) {
            return Optional.of(new Sniff("jpg", "image/jpeg", Kind.IMAGE));
        }
        // GIF87a / GIF89a
        if (head.length >= 6 && head[0] == 'G' && head[1] == 'I' && head[2] == 'F' && head[3] == '8'
                && (head[4] == '7' || head[4] == '9') && head[5] == 'a') {
            return Optional.of(new Sniff("gif", "image/gif", Kind.IMAGE));
        }
        // WEBP: RIFF....WEBP
        if (head.length >= 12 && head[0] == 'R' && head[1] == 'I' && head[2] == 'F' && head[3] == 'F'
                && head[8] == 'W' && head[9] == 'E' && head[10] == 'B' && head[11] == 'P') {
            return Optional.of(new Sniff("webp", "image/webp", Kind.IMAGE));
        }
        // MP4 / MOV: 偏移 4~7 是 ftyp。mov 的 brand 一般是 qt  ，其余归 mp4。
        if (head.length >= 12 && head[4] == 'f' && head[5] == 't' && head[6] == 'y' && head[7] == 'p') {
            boolean quickTime = head[8] == 'q' && head[9] == 't';
            return Optional.of(quickTime
                    ? new Sniff("mov", "video/quicktime", Kind.VIDEO)
                    : new Sniff("mp4", "video/mp4", Kind.VIDEO));
        }
        // WebM / Matroska: 1A 45 DF A3
        if (head.length >= 4 && (head[0] & 0xFF) == 0x1A && (head[1] & 0xFF) == 0x45
                && (head[2] & 0xFF) == 0xDF && (head[3] & 0xFF) == 0xA3) {
            return Optional.of(new Sniff("webm", "video/webm", Kind.VIDEO));
        }
        return Optional.empty();
    }

    /** 从流里嗅探头部；流会被读完关闭，调用方需要另一路输入流来落盘。 */
    static Optional<Sniff> sniffStream(InputStream in) throws IOException {
        byte[] head = new byte[SNIFF_BYTES];
        int read = 0;
        while (read < head.length) {
            int n = in.read(head, read, head.length - read);
            if (n < 0) break;
            read += n;
        }
        if (read == 0) return Optional.empty();
        byte[] exact = new byte[read];
        System.arraycopy(head, 0, exact, 0, read);
        return sniff(exact);
    }

    /**
     * 流式落盘，返回写入的字节数。
     *
     * <p>先写 {@code .part} 再改名：写一半失败时目录里不会留下一个能读出半截内容的
     * {@code cm-*.mp4} —— 读取端只看最终文件名，半截文件会被当成正常视频播。
     */
    synchronized long store(String fileName, InputStream in, long maxBytes) throws IOException {
        Files.createDirectories(directory);
        Path target = directory.resolve(fileName).normalize();
        if (!target.startsWith(directory)) {
            throw new IOException("media path escapes storage directory");
        }
        // 锁住最终名，并发同 uuid 直接报错（uuid 撞名概率可忽略，撞了就是攻击）。
        if (Files.exists(target)) {
            throw new IOException("media file already exists");
        }
        Path temp = directory.resolve(fileName + ".part").normalize();
        long total = 0;
        try {
            try (var out = Files.newOutputStream(temp,
                    StandardOpenOption.CREATE_NEW, StandardOpenOption.WRITE)) {
                byte[] buffer = new byte[64 * 1024];
                int n;
                while ((n = in.read(buffer)) > 0) {
                    total += n;
                    if (total > maxBytes) {
                        throw new MediaTooLargeException(maxBytes);
                    }
                    out.write(buffer, 0, n);
                }
            }
            Files.move(temp, target, java.nio.file.StandardCopyOption.ATOMIC_MOVE);
            return total;
        } catch (IOException | RuntimeException error) {
            // 清理半截文件：失败后目录里留个 .part 会让下一次上传以为撞名。
            try {
                Files.deleteIfExists(temp);
            } catch (IOException ignored) {
                // 清理失败不该盖住原始异常
            }
            throw error;
        }
    }

    /** 解析待读取的文件名；不在白名单或不存在则返回空。 */
    Optional<Path> resolve(String fileName) {
        if (fileName == null || !FILE_NAME.matcher(fileName).matches()) {
            return Optional.empty();
        }
        Path target = directory.resolve(fileName).normalize();
        if (!target.startsWith(directory) || !Files.isRegularFile(target)) {
            return Optional.empty();
        }
        return Optional.of(target);
    }

    /**
     * 删除一个附件文件。写库失败时回滚用 —— 库和磁盘必须同生同死，
     * 不然库里有记录、磁盘没文件，页面就是永久裂图。
     */
    synchronized void delete(String fileName) {
        resolve(fileName).ifPresent(path -> {
            try {
                Files.deleteIfExists(path);
            } catch (IOException ignored) {
                // 回滚清理失败不该盖住原始异常；孤儿文件由后续 GC 处理
            }
        });
    }

    /**
     * 生成文件名。{@code cm-<uuid>.<ext>}。
     *
     * <p>不用 userId 是因为附件免鉴权读取，把 {@code usr_xxx} 贴进 URL 等于公开内部主键；
     * 不用时间戳是因为视频一天可能传好几条，时间戳没有额外价值，uuid 还顺手保证了不可猜。
     */
    static String newFileName(String extension) {
        return "cm-" + java.util.UUID.randomUUID().toString().replace("-", "")
                + "." + extension.toLowerCase(Locale.ROOT);
    }

    static String contentType(String fileName) {
        String lower = fileName.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".gif")) return "image/gif";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".mp4")) return "video/mp4";
        if (lower.endsWith(".webm")) return "video/webm";
        if (lower.endsWith(".mov")) return "video/quicktime";
        return "application/octet-stream";
    }

    /** 超过上限时抛出，好让调用方区分「太大」和「写盘失败」。 */
    static class MediaTooLargeException extends RuntimeException {
        MediaTooLargeException(long maxBytes) {
            super("media exceeds " + maxBytes + " bytes");
        }
    }
}
