package cn.beiming.engagement.persistence;

/**
 * 同键不同指纹。由调用模块映射成自己的幂等冲突码（activity 是 {@code 409/49617}），
 * 让「库里已有记录」这条路径与「内存已有记录」返回同一个业务错误码，而不是被兜底成 500。
 */
public class IdempotencyFingerprintConflict extends RuntimeException {
    public IdempotencyFingerprintConflict() {
        super("idempotency key conflict");
    }
}
