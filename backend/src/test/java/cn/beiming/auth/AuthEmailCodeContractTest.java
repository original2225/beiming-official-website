package cn.beiming.auth;

import cn.beiming.core.BusinessCoreServiceApplication;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

import java.util.HashMap;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

/**
 * 邮箱验证码三条接口的契约测试（2026-12-12 补）。
 *
 * <p>契约见 docs/api-reference.md「auth 模块接口」→「邮箱验证码与自助改昵称」。
 *
 * <p>测试环境没有配置 spring.mail.username，MailService.isConfigured() 恒为 false，
 * 因此发码的「成功投递」分支不可达；本类只断言真实可达的分支：字段校验、账号占用、
 * 未登录、无待验证码。不发码就无法真实验证 43125/43126/43127 三条，故不硬凑。
 */
@SpringBootTest(classes = BusinessCoreServiceApplication.class, properties = "server.port=8130")
class AuthEmailCodeContractTest extends BusinessCoreAuthContractCases {

    @Test
    @DisplayName("AUTH-EMAIL-001 registration code rejects malformed email with 400/40001")
    void registrationCodeRejectsMalformedEmail() throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", "not-an-email");
        performJson(post("/api/v1/auth/email/code"), body, 400, 40001);
    }

    @Test
    @DisplayName("AUTH-EMAIL-002 registration code returns 503/43121 when mail channel is not configured")
    void registrationCodeWithoutMailChannel() throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", "23456789@qq.com");
        performJson(post("/api/v1/auth/email/code"), body, 503, 43121);
    }

    @Test
    @DisplayName("AUTH-EMAIL-003 registration code rejects an email already bound to another account")
    void registrationCodeRejectsUsedEmail() throws Exception {
        String token = login("user");
        Map<String, Object> contacts = new HashMap<>();
        contacts.put("email", "123456789@qq.com");
        contacts.put("reason", "占用测试");
        performJson(patch("/api/v1/auth/me/contacts").header("Authorization", "Bearer " + token), contacts, 200);

        Map<String, Object> body = new HashMap<>();
        body.put("email", "123456789@qq.com");
        performJson(post("/api/v1/auth/email/code"), body, 409, 43118);
    }

    @Test
    @DisplayName("AUTH-EMAIL-004 authenticated code request requires a bearer token")
    void authenticatedCodeRequiresToken() throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", "45678901@qq.com");
        performJson(post("/api/v1/auth/me/email/code"), body, 401, 41000);
    }

    @Test
    @DisplayName("AUTH-EMAIL-005 authenticated code request returns 503/43121 without mail channel")
    void authenticatedCodeWithoutMailChannel() throws Exception {
        String token = login("user");
        Map<String, Object> body = new HashMap<>();
        body.put("email", "45678901@qq.com");
        performJson(post("/api/v1/auth/me/email/code").header("Authorization", "Bearer " + token), body, 503, 43121);
    }

    @Test
    @DisplayName("AUTH-EMAIL-006 verify requires a bearer token")
    void verifyRequiresToken() throws Exception {
        Map<String, Object> body = new HashMap<>();
        body.put("email", "45678901@qq.com");
        body.put("code", "123456");
        performJson(post("/api/v1/auth/me/email/verify"), body, 401, 41000);
    }

    @Test
    @DisplayName("AUTH-EMAIL-007 verify rejects a non six-digit code with 400/40001")
    void verifyRejectsMalformedCode() throws Exception {
        String token = login("user");
        Map<String, Object> body = new HashMap<>();
        body.put("email", "45678901@qq.com");
        body.put("code", "12ab");
        performJson(post("/api/v1/auth/me/email/verify").header("Authorization", "Bearer " + token), body, 400, 40001);
    }

    @Test
    @DisplayName("AUTH-EMAIL-008 verify without a pending code returns 400/43124")
    void verifyWithoutPendingCode() throws Exception {
        String token = login("user");
        Map<String, Object> body = new HashMap<>();
        body.put("email", "45678901@qq.com");
        body.put("code", "123456");
        var result = performJson(post("/api/v1/auth/me/email/verify").header("Authorization", "Bearer " + token), body, 400);
        assertThat(result.path("code").asInt()).isEqualTo(43124);
    }
}
