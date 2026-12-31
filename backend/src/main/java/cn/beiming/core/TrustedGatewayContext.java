package cn.beiming.core;

import jakarta.servlet.http.HttpServletRequest;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.Optional;
import java.util.regex.Pattern;

/**
 * 网关透传上下文（X-Gateway-Internal-* / X-Beiming-Actor-*）的共享验签器。
 *
 * <p>2026-12-31 安全整改：网关已给每个上游请求发送
 * {@code X-Gateway-Internal-Timestamp} 与 HMAC-SHA256 签名的
 * {@code X-Gateway-Internal-Signature}（见 apigateway GatewayModule#sanitizedHeaders 与
 * GatewayInternalSigner），但只有 ops-core 验签，其余模块（guide / material / community /
 * notification / admin / exam / onboarding / attendance / activity / calendar / changelog /
 * portal-core / profile …）只读三个 {@code X-Beiming-Actor-*} 头就当作已认证主体。
 * 结果是：任何人对着未脱外壳的 8135 端口发一个
 * {@code X-Gateway-Internal-Request-Id: x} + {@code X-Beiming-Actor-UserId: fake-owner} +
 * {@code X-Beiming-Actor-Roles: OWNER}，就能以 OWNER 身份调用 /api/v1/admin/overview。
 *
 * <p>统一后端（unified-backend）把网关与全部业务模块挂在同一个进程里，请求不经过网关转发，
 * 所以必须由消费这些头的模块自己验签。本类给出唯一口径：
 * {@link #verify(HttpServletRequest, String)} 校验签名、时间窗与各字段口径，
 * 并返回验签通过的主体；验签失败（缺头、格式错、超时、签名不符）返回
 * {@link Result#INVALID}，由调用方按各自错误码回 498xx「auth incompatible」，绝不能当已认证。
 */
public final class TrustedGatewayContext {
    private static final Pattern REQUEST_ID = Pattern.compile("[A-Za-z0-9_.:-]{1,128}");
    private static final Pattern SIGNATURE = Pattern.compile("[a-f0-9]{64}");
    private static final Duration ALLOWED_SKEW = Duration.ofMinutes(5);

    private TrustedGatewayContext() {
    }

    /** 验签结果：{@code ABSENT} = 请求没带网关上下文头；{@code INVALID} = 带了但不可信。 */
    public enum Status { ABSENT, INVALID, VALID }

    public record Verification(Status status, String userId, java.util.List<String> roles,
                               java.util.List<String> permissions, String minecraftId, String minecraftUuid) {
        public boolean isValid() {
            return status == Status.VALID;
        }

        public boolean isInvalid() {
            return status == Status.INVALID;
        }
    }

    /**
     * 验签网关上下文。签名密钥取 {@code api-gateway.internal-signing-secret}（与网关发送端同一属性）；
     * 未配置密钥时视为「无可信上下文」——宁可 401 也不放行未验签的头。
     */
    public static Verification verify(HttpServletRequest request, String signingSecret) {
        if (request == null) {
            return new Verification(Status.ABSENT, null, null, null, null, null);
        }
        String gatewayRequestId = request.getHeader("X-Gateway-Internal-Request-Id");
        String actorUserId = request.getHeader("X-Beiming-Actor-User-Id");
        String rolesHeader = request.getHeader("X-Beiming-Actor-Roles");
        if (gatewayRequestId == null && actorUserId == null && rolesHeader == null) {
            return new Verification(Status.ABSENT, null, null, null, null, null);
        }
        if (gatewayRequestId == null || !REQUEST_ID.matcher(gatewayRequestId).matches()) {
            return invalid();
        }
        if (actorUserId == null || actorUserId.isBlank()) {
            return invalid();
        }
        String signature = request.getHeader("X-Gateway-Internal-Signature");
        String timestamp = request.getHeader("X-Gateway-Internal-Timestamp");
        if (timestamp == null || timestamp.isBlank() || signature == null || !SIGNATURE.matcher(signature).matches()) {
            return invalid();
        }
        if (signingSecret == null || signingSecret.isBlank()) {
            return invalid();
        }
        try {
            Instant signedAt = Instant.parse(timestamp);
            if (Duration.between(signedAt, Instant.now()).abs().compareTo(ALLOWED_SKEW) > 0) {
                return invalid();
            }
        } catch (DateTimeParseException ex) {
            return invalid();
        }
        String roles = rolesHeader == null ? "" : rolesHeader;
        String permissions = request.getHeader("X-Beiming-Actor-Permissions");
        if (permissions == null) {
            permissions = "";
        }
        String minecraftId = request.getHeader("X-Beiming-Actor-Minecraft-Id");
        String minecraftUuid = request.getHeader("X-Beiming-Actor-Minecraft-Uuid");
        String expected = sign(signingSecret, request.getMethod().toUpperCase(java.util.Locale.ROOT),
                request.getRequestURI(), gatewayRequestId, actorUserId.trim(), roles, permissions, timestamp,
                minecraftId, minecraftUuid);
        if (expected == null || !expected.equals(signature)) {
            return invalid();
        }
        java.util.List<String> roleList = splitCsv(roles);
        java.util.List<String> permissionList = splitCsv(permissions);
        return new Verification(Status.VALID, actorUserId.trim(), roleList, permissionList, minecraftId, minecraftUuid);
    }

    private static Verification invalid() {
        return new Verification(Status.INVALID, null, null, null, null, null);
    }

    private static java.util.List<String> splitCsv(String header) {
        java.util.List<String> values = new java.util.ArrayList<>();
        if (header == null) {
            return values;
        }
        for (String part : header.split(",")) {
            if (!part.isBlank()) {
                values.add(part.trim());
            }
        }
        return values;
    }

    /** 与网关发送端 GatewayInternalSigner / ops-core TrustedGatewayAuth 相同的签名口径。 */
    public static String sign(String secret, String method, String path, String requestId, String userId,
                              String roles, String permissions, String timestamp, String minecraftId,
                              String minecraftUuid) {
        try {
            String plain = String.join("\n",
                    method,
                    path,
                    requestId,
                    userId,
                    roles == null ? "" : roles,
                    permissions == null ? "" : permissions,
                    timestamp,
                    minecraftId == null ? "" : minecraftId,
                    minecraftUuid == null ? "" : minecraftUuid);
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256"));
            byte[] digest = mac.doFinal(plain.getBytes(StandardCharsets.UTF_8));
            StringBuilder hex = new StringBuilder();
            for (byte item : digest) {
                hex.append(String.format("%02x", item));
            }
            return hex.toString();
        } catch (Exception ex) {
            return null;
        }
    }

    /** 测试/兼容用：把 {@link Verification} 的 Optional 形态暴露出来。 */
    public static Optional<Verification> verifyOptional(HttpServletRequest request, String signingSecret) {
        Verification verification = verify(request, signingSecret);
        return verification.isValid() ? Optional.of(verification) : Optional.empty();
    }
}