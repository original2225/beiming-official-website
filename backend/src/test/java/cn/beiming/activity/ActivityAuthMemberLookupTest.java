package cn.beiming.activity;

import cn.beiming.core.AuthSessionResolver;
import cn.beiming.core.MemberLookup;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mock.web.MockHttpServletRequest;

import java.util.Collections;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Optional;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 2026-12-06：真实会话下的成员号取自 {@link MemberLookup}。
 *
 * <p>此前 {@code realSession} 把 {@code memberId} 写死 {@code null}，导致 {@code requiresMember}
 * 的活动对真实用户一律 49620（页面看到的是「资格不足」）。修法不动 {@code ResolvedSession}，
 * 由 profile 实现只读契约、activity 消费。这三条用例锁住消费侧的三条分支：
 * 建档了给号、没建档给 null、契约没接上也不炸。
 */
class ActivityAuthMemberLookupTest {

    private static <T> ObjectProvider<T> provider(T value) {
        return new ObjectProvider<>() {
            @Override
            public T getObject() {
                return value;
            }

            @Override
            public T getObject(Object... args) {
                return value;
            }

            @Override
            public T getIfAvailable() {
                return value;
            }

            @Override
            public T getIfUnique() {
                return value;
            }

            @Override
            public Iterator<T> iterator() {
                return Collections.singletonList(value).iterator();
            }
        };
    }

    private static ActivityAuth authWith(MemberLookup lookup) {
        AuthSessionResolver resolver = authorization ->
                "Bearer real-token".equals(authorization)
                        ? new AuthSessionResolver.ResolvedSession("real-user", "RealUser", "USER", List.of(), null)
                        : null;
        return new ActivityAuth(provider(resolver), provider(lookup));
    }

    private static MockHttpServletRequest realRequest() {
        MockHttpServletRequest request = new MockHttpServletRequest();
        request.addHeader("Authorization", "Bearer real-token");
        return request;
    }

    @Test
    void 真实会话下已建档用户拿得到成员号() {
        ActivityAuth auth = authWith(userId -> "real-user".equals(userId)
                ? Optional.of("mem-42")
                : Optional.empty());

        Actor actor = auth.current(realRequest());

        assertThat(actor.userId).isEqualTo("real-user");
        assertThat(actor.memberId).isEqualTo("mem-42");
        assertThat(actor.authMode).isEqualTo("REAL_SESSION");
    }

    @Test
    void 真实会话下未建档用户成员号仍为空_报名据此回49620() {
        ActivityAuth auth = authWith(userId -> Optional.empty());

        Actor actor = auth.current(realRequest());

        assertThat(actor.memberId).isNull();
        assertThat(actor.authMode).isEqualTo("REAL_SESSION");
    }

    @Test
    void 没有接上成员号契约时不影响登录_只是成员号为空() {
        ActivityAuth auth = new ActivityAuth(
                provider((AuthSessionResolver) authorization ->
                        new AuthSessionResolver.ResolvedSession("real-user", "RealUser", "USER", List.of(), Map.of())),
                provider((MemberLookup) null));

        Actor actor = auth.current(realRequest());

        assertThat(actor.userId).isEqualTo("real-user");
        assertThat(actor.memberId).isNull();
    }
}
