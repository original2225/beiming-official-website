package cn.beiming.notification;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.mail.SimpleMailMessage;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;

/**
 * 发信通道 —— 找回密码、新设备登录验证都靠它。
 *
 * <p>配置来自 {@code application.yml} 的 {@code spring.mail.*}，实际取值走环境变量
 * {@code BM_MAIL_HOST / BM_MAIL_PORT / BM_MAIL_USERNAME / BM_MAIL_PASSWORD}，
 * 放在 {@code compose.local.env}（不进仓库）。QQ 邮箱的 password 是**授权码**，
 * 不是 QQ 登录密码。</p>
 *
 * <p>关键约定：<b>没配置时绝不假装发送成功。</b>
 * {@code spring.mail.host} 为空时 Spring Boot 根本不会创建 {@code JavaMailSender} bean，
 * 所以这里用 {@link ObjectProvider} 懒取，并且把"未配置"和"发信失败"分开报，
 * 免得调用方把 {@code false} 当成已发出的假绿。</p>
 */
@Service
public class MailService {

    private static final Logger log = LoggerFactory.getLogger(MailService.class);

    private final ObjectProvider<JavaMailSender> senders;
    private final String from;

    public MailService(ObjectProvider<JavaMailSender> senders,
                       @Value("${spring.mail.username:}") String from) {
        this.senders = senders;
        this.from = from;
    }

    /** 发信通道是否可用：host 没配时 JavaMailSender bean 不存在，这里会拿到 null。 */
    public boolean isConfigured() {
        return senders.getIfAvailable() != null && from != null && !from.isBlank();
    }

    /** 发信账号（QQ 邮箱地址），用于日志和自检接口回显。 */
    public String fromAddress() {
        return from;
    }

    /**
     * 发一封纯文本邮件。
     *
     * @throws MailNotConfiguredException 发信通道没配 —— 调用方要把它当成"功能不可用"而不是"发送失败"
     * @throws MailDeliveryException      配了但发送抛错（网络、授权码错、被限流）
     */
    public void send(String to, String subject, String text) {
        JavaMailSender sender = senders.getIfAvailable();
        if (sender == null || from == null || from.isBlank()) {
            throw new MailNotConfiguredException(
                    "发信通道未配置：缺少 BM_MAIL_HOST / BM_MAIL_USERNAME / BM_MAIL_PASSWORD");
        }
        if (to == null || to.isBlank()) {
            throw new IllegalArgumentException("收件地址为空");
        }
        SimpleMailMessage message = new SimpleMailMessage();
        message.setFrom(from);
        message.setTo(to);
        message.setSubject(subject == null ? "" : subject);
        message.setText(text == null ? "" : text);
        try {
            sender.send(message);
            log.info("mail sent to={} subject={}", mask(to), subject);
        } catch (RuntimeException e) {
            log.warn("mail send failed to={} subject={}: {}", mask(to), subject, e.getMessage());
            throw new MailDeliveryException("发信失败：" + safeMessage(e), e);
        }
    }

    /** 日志里别写全量邮箱。 */
    private static String mask(String address) {
        int at = address.indexOf('@');
        if (at <= 1) {
            return "***";
        }
        String name = address.substring(0, at);
        String head = name.length() <= 2 ? name.substring(0, 1) : name.substring(0, 2);
        return head + "***" + address.substring(at);
    }

    private static String safeMessage(Throwable e) {
        String m = e.getMessage();
        return m == null || m.isBlank() ? e.getClass().getSimpleName() : m;
    }

    /** 发信通道未配置。 */
    public static class MailNotConfiguredException extends RuntimeException {
        public MailNotConfiguredException(String message) {
            super(message);
        }
    }

    /** 配了但没发出去。 */
    public static class MailDeliveryException extends RuntimeException {
        public MailDeliveryException(String message, Throwable cause) {
            super(message, cause);
        }
    }
}
