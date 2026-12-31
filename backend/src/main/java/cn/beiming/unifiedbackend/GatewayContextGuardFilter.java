package cn.beiming.unifiedbackend;

import cn.beiming.core.TrustedGatewayContext;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletRequestWrapper;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.web.filter.OncePerRequestFilter;

import java.io.IOException;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 统一后端入口的网关上下文头守卫（2026-12-31 安全整改）。
 *
 * <p>统一后端把网关和全部业务模块挂在同一个进程里，业务模块直接读
 * {@code X-Gateway-Internal-Request-Id} / {@code X-Beiming-Actor-*} 当作已认证主体。
 * 这些头在生产环境没有任何东西校验，任何人对着 8135 端口发
 * {@code X-Beiming-Actor-UserId: fake-owner} + {@code X-Beiming-Actor-Roles: OWNER}
 * 就能以 OWNER 身份调用 /api/v1/admin/overview（实测 200）。
 *
 * <p>网关真正转发时会带上 {@code X-Gateway-Internal-Timestamp} 和 HMAC-SHA256 的
 * {@code X-Gateway-Internal-Signature}（见 apigateway GatewayModule#sanitizedHeaders）。
 * 本过滤器在入口按 {@link TrustedGatewayContext#verify} 的口径验签：验不过就把所有
 * 网关头从请求里剥掉，下游模块按「没有可信上下文」处理 → 回落 Bearer 或 401，
 * 而不是拿伪造的身份当已登录用户。
 */
@Configuration
class UnifiedBackendGatewayContextGuardConfig {

    @Bean
    FilterRegistrationBean<GatewayContextGuardFilter> gatewayContextGuardFilter(
            @Value("${api-gateway.internal-signing-secret:}") String signingSecret) {
        FilterRegistrationBean<GatewayContextGuardFilter> registration = new FilterRegistrationBean<>();
        registration.setFilter(new GatewayContextGuardFilter(signingSecret));
        // 要排在 BusinessCoreRequestIdFilter 之后、业务模块之前？不需要：本过滤器只判断
        // 上下文头并包装请求，不依赖 requestId 属性，放到最前面也能生效。
        registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
        registration.addUrlPatterns("/api/v1/*");
        return registration;
    }
}

class GatewayContextGuardFilter extends OncePerRequestFilter {
    private static final String ACTOR_PREFIX = "x-beiming-actor-";
    private static final String GATEWAY_PREFIX = "x-gateway-internal-";

    private final String signingSecret;

    GatewayContextGuardFilter(String signingSecret) {
        this.signingSecret = signingSecret;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
            throws ServletException, IOException {
        TrustedGatewayContext.Verification verification =
                TrustedGatewayContext.verify(request, signingSecret);
        if (verification.status() == TrustedGatewayContext.Status.VALID) {
            filterChain.doFilter(request, response);
            return;
        }
        if (verification.status() == TrustedGatewayContext.Status.ABSENT) {
            // 没有网关上下文头：普通 Bearer 请求，原样放行。
            filterChain.doFilter(request, response);
            return;
        }
        // 带了上下文头但验不过（缺签名 / 过期 / 签名不符 / 密钥未配置）：
        // 剥掉全部网关身份头，下游只能走真实会话，不可能把伪造头当已认证。
        filterChain.doFilter(new StrippedGatewayContextRequest(request), response);
    }
}

class StrippedGatewayContextRequest extends HttpServletRequestWrapper {
    StrippedGatewayContextRequest(HttpServletRequest request) {
        super(request);
    }

    private static boolean isGatewayHeader(String name) {
        if (name == null) {
            return false;
        }
        String lower = name.toLowerCase(java.util.Locale.ROOT);
        return lower.startsWith("x-beiming-actor-") || lower.startsWith("x-gateway-internal-");
    }

    @Override
    public String getHeader(String name) {
        return isGatewayHeader(name) ? null : super.getHeader(name);
    }

    @Override
    public Enumeration<String> getHeaders(String name) {
        return isGatewayHeader(name) ? Collections.emptyEnumeration() : super.getHeaders(name);
    }

    @Override
    public Enumeration<String> getHeaderNames() {
        Enumeration<String> names = super.getHeaderNames();
        if (names == null) {
            return Collections.emptyEnumeration();
        }
        java.util.List<String> kept = new java.util.ArrayList<>();
        while (names.hasMoreElements()) {
            String name = names.nextElement();
            if (!isGatewayHeader(name)) {
                kept.add(name);
            }
        }
        return Collections.enumeration(kept);
    }

    @Override
    public Map<String, String> getTrailerFields() {
        return super.getTrailerFields();
    }
}