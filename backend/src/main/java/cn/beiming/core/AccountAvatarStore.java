package cn.beiming.core;

/**
 * 账号级头像的跨模块契约。
 *
 * <p>头像属于账号而不是成员档案：成员档案只在白名单考核通过后建立，而注册用户
 * （{@code PENDING_PROFILE}）同样需要能设置头像。历史上 profile 侧三个个人接口
 * （{@code GET /profile/me}、{@code POST /profile/me/avatar}、{@code PATCH /profile/me}）
 * 第一行就调 {@code profileByUserId}，没有成员档案一律 {@code 43200 profile not found}，
 * 于是新注册用户的个人档案页整页不可用。
 *
 * <p>这个接口把「账号头像地址」的读写收成两个方法，由 auth 模块实现（它是
 * {@code auth_users} 的所有者），供 profile 在没有成员档案时使用。放在 core 而不是
 * 任一侧的包里：与其他跨模块契约同理，各模块源码边界扫描禁止出现跨模块包名。
 */
public interface AccountAvatarStore {

    /**
     * 读取账号头像地址。
     *
     * @param userId auth 用户 ID
     * @return 头像相对地址；账号不存在或从未设置过返回 {@code null}
     */
    String avatarUrlOf(String userId);

    /**
     * 写入账号头像地址。
     *
     * @param userId auth 用户 ID
     * @param url    头像相对地址；传 {@code null} 表示清除
     */
    void saveAvatarUrl(String userId, String url);
}
