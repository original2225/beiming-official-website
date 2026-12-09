package cn.beiming.community;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 评论初筛的规则验收：不需要起 Spring，纯判定逻辑。
 */
class CommentModerationTest {

    @Test
    void normalCommentPassesAndBecomesVisibleImmediately() {
        assertThat(CommentModeration.check("这条帖子的思路我认可，想补充两点。").level())
                .isEqualTo(CommentModeration.Level.PASS);
        assertThat(CommentModeration.check("Does anyone have the changelog for 1.21?").level())
                .isEqualTo(CommentModeration.Level.PASS);
    }

    @Test
    void illegalTradeIsBlocked() {
        assertThat(CommentModeration.check("需要代开发票的私信我").blocked()).isTrue();
        assertThat(CommentModeration.check("办证刻章，当天出").blocked()).isTrue();
        assertThat(CommentModeration.check("刷单返利，日赚三百").blocked()).isTrue();
    }

    @Test
    void obfuscatedWordingIsStillCaught() {
        // 插空格、加符号、全角，都先归一化再判定
        assertThat(CommentModeration.check("代 开 发 票，需要的联系").blocked()).isTrue();
        assertThat(CommentModeration.check("傻 * 逼 一样的问题").needsReview()).isTrue();
        // 2026-12-09：外链不再算可疑，全角也一样放行
        assertThat(CommentModeration.check("ｈｔｔｐ://example.com/a").needsReview()).isFalse();
    }

    @Test
    void suspiciousCommentsGoToHumanReview() {
        assertThat(CommentModeration.check("有意者加我微信详聊").needsReview()).isTrue();
        assertThat(CommentModeration.check("我的企鹅 123456789").needsReview()).isTrue();
        assertThat(CommentModeration.check("aaaaaaaaaaaaaaaa").needsReview()).isTrue();
    }

    /**
     * 2026-12-09 花蝉定的：链接本身不是风险信号，外链从「可疑」里摘掉了。
     * MC 社区里贴 mod 站、GitHub、资源站是日常，拦掉等于把正常分享也排队。
     */
    @Test
    void plainLinksDoNotTriggerReview() {
        assertThat(CommentModeration.check("这个模组在 mcmod.cn 上有，搜名字就找到了").needsReview()).isFalse();
        assertThat(CommentModeration.check("官网 github.com 上有开源代码吗").needsReview()).isFalse();
        assertThat(CommentModeration.check("刚看了个红石塔教程 bilibili.com/video/BV1xx411c7mD").needsReview()).isFalse();
        assertThat(CommentModeration.check("看这里 https://t.cn/abc123").needsReview()).isFalse();
        // 但「链接 + 加我微信」这种引流式写法仍然进人工
        assertThat(CommentModeration.check("加我微信 abc12345，点这里 https://t.cn/abc123").needsReview()).isTrue();
    }

    @Test
    void verdictCarriesTheHitLabelsForOperators() {
        CommentModeration.Verdict verdict = CommentModeration.check("加我微信，也可以扫码");
        assertThat(verdict.level()).isEqualTo(CommentModeration.Level.REVIEW);
        assertThat(verdict.hits()).isNotEmpty();
        assertThat(verdict.reason()).isNotBlank();
    }
}
