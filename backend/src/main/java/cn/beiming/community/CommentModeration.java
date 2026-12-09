package cn.beiming.community;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * 评论内容初筛。
 *
 * <p>三级判定，目的是把「人工逐条审」压成「只审机器拿不准的」：
 * <ul>
 *   <li>{@link Level#BLOCK} —— 明确违规（违法交易、赌博、色情招揽、诈骗话术），
 *       直接拒绝并且不入库；</li>
 *   <li>{@link Level#REVIEW} —— 可疑（联系方式、外链、广告招揽、辱骂、刷屏），
 *       进人工队列，作者本人能看到自己那条「审核中」；</li>
 *   <li>{@link Level#PASS} —— 正常内容，立即公开。</li>
 * </ul>
 *
 * <p>判定前先归一化：全角转半角、去掉空白与常见分隔符、统一小写。
 * 这样「傻 * 逼」「加 我 微 信」「ｈｔｔｐ://」这类插符号、全角写法也会被还原后命中。
 *
 * <p>词表按类别维护，新增时只加词、不改结构；误伤率靠 REVIEW 档兜住 ——
 * 可疑内容只是多一道人工，不会让正常用户的内容凭空消失。
 */
final class CommentModeration {

    enum Level { PASS, REVIEW, BLOCK }

    record Verdict(Level level, List<String> hits, String reason) {
        boolean blocked() { return level == Level.BLOCK; }
        boolean needsReview() { return level == Level.REVIEW; }
    }

    private static final Verdict PASS = new Verdict(Level.PASS, List.of(), null);

    /** 明确违规：命中即拒绝，不入库。 */
    private static final List<Rule> BLOCK_RULES = List.of(
            rule("违法交易", "(代开|代.{0,2}开).{0,6}发票", "代办.{0,4}证", "办.{0,2}证.{0,4}刻章",
                    "刷单", "代考", "代写论文", "枪支", "弹药", "毒品", "迷药", "冰毒",
                    "银行卡.{0,4}出售", "实名.{0,4}卡.{0,4}出售"),
            rule("赌博", "博彩", "赌球", "六合彩", "时时彩", "网赌", "百家乐", "老虎机.{0,4}下注"),
            rule("色情招揽", "约炮", "裸聊", "色情服务", "上门服务.{0,6}小姐", "楼凤"),
            rule("诈骗话术", "刷单返利", "日赚.{0,4}元", "躺赚", "稳赚不赔", "包过.{0,4}考试",
                    "内部渠道.{0,4}改分")
    );

    /** 可疑：进人工队列。 */
    private static final List<Rule> REVIEW_RULES = List.of(
            // 注意：判定前已把冒号、斜杠、点全部去掉，所以这里的正则必须写「归一化之后」的样子，
            // 不能再写 https?:// 或 qq: 这类带符号的形式（否则永远匹配不上）。
            rule("联系方式", "(加|留|私).{0,4}(qq|扣扣|企鹅)", "vx|wx|威信|薇信|微信号?",
                    "(加|留).{0,4}手机", "(?<![0-9])1[3-9][0-9]{9}(?![0-9])",
                    "(qq|扣扣|企鹅|vx|wx)[0-9]{5,11}"),
            rule("广告招揽", "加我", "私聊", "接单", "代练", "出售", "收号", "低价出", "有意者",
                    "点击.{0,4}链接", "名额有限", "扫码"),
            rule("辱骂", "傻逼", "傻b", "智障", "脑残", "去死", "废物东西", "狗东西"),
            rule("刷屏", "([\\u4e00-\\u9fa5a-z0-9])\\1{7,}")
    );

    /*
     * 外链：**已从判定里摘除**（2026-12-09 花蝉定）。
     *
     * 原来它是一条 REVIEW 规则，只要正文出现 `xxx.com` 就送人工。实测一个普通 MC 社区帖子：
     * 「这个模组在 mcmod.cn 上有」命中 `mcmodcn`、「官网 github.com 上有源码吗」命中 `githubcom`
     * —— 贴 mod 站、GitHub、资源站是这类社区的日常，拦掉等于把正常分享也排队，
     * 「发出去马上能看见」的改动会被这条规则吃掉一半。
     *
     * 真正该拦的是「加我微信」「私聊接单」那类，已经在「联系方式」「广告招揽」里；
     * 链接本身不是风险信号。以后要统计链接帖或单独调策略，原正则在这里：
     *   https?|www|[a-z0-9-]+(com|cn|net|top|xyz|cc|vip)(?![a-z])|tcn[a-z0-9]|dwz
     * （注意判定前已归一化，点和斜杠都被去掉了，所以实际匹配的是 `mcmodcn` 这种连写形态。）
     */

    private CommentModeration() {
    }

    static Verdict check(String body) {
        if (body == null || body.isBlank()) {
            return PASS;
        }
        String normalized = normalize(body);
        if (normalized.isEmpty()) {
            return PASS;
        }

        List<String> blockHits = collect(BLOCK_RULES, normalized);
        if (!blockHits.isEmpty()) {
            return new Verdict(Level.BLOCK, blockHits, "评论包含违规内容");
        }

        List<String> reviewHits = collect(REVIEW_RULES, normalized);
        if (!reviewHits.isEmpty()) {
            return new Verdict(Level.REVIEW, reviewHits, "评论需要人工确认");
        }

        // 结构特征：整体几乎是符号、或者跟正文完全不成比例的长串重复
        if (looksLikeSpam(body)) {
            return new Verdict(Level.REVIEW, List.of("结构异常"), "评论需要人工确认");
        }

        return PASS;
    }

    private static List<String> collect(List<Rule> rules, String normalized) {
        Set<String> hits = new LinkedHashSet<>();
        for (Rule rule : rules) {
            if (rule.pattern.matcher(normalized).find()) {
                hits.add(rule.label);
            }
        }
        return new ArrayList<>(hits);
    }

    /**
     * 归一化：全角转半角、去掉空白/标点/零宽字符、小写。
     * 只保留中日韩字符、字母、数字 —— 正是这一步让「傻*逼」还原成「傻逼」。
     */
    private static String normalize(String body) {
        StringBuilder sb = new StringBuilder(body.length());
        for (int i = 0; i < body.length(); i++) {
            char c = body.charAt(i);
            if (c >= '！' && c <= '～') {
                c = (char) (c - 0xFEE0);
            } else if (c == '　') {
                c = ' ';
            }
            if (Character.isLetterOrDigit(c)) {
                sb.append(Character.toLowerCase(c));
            }
        }
        return sb.toString().toLowerCase(Locale.ROOT);
    }

    /** 整条评论几乎没有文字内容，或者全部由同一批符号组成 —— 交给人工看一眼。 */
    private static boolean looksLikeSpam(String body) {
        long letters = body.chars().filter(Character::isLetterOrDigit).count();
        long visible = body.chars().filter(c -> !Character.isWhitespace(c)).count();
        if (visible >= 8 && letters * 3 < visible) {
            return true;
        }
        String distinct = body.chars().filter(Character::isLetterOrDigit)
                .distinct().collect(StringBuilder::new, StringBuilder::appendCodePoint, StringBuilder::append)
                .toString();
        return letters >= 12 && distinct.length() <= 2;
    }

    private record Rule(String label, Pattern pattern) {
    }

    private static Rule rule(String label, String... regexes) {
        String joined = String.join("|", regexes);
        return new Rule(label, Pattern.compile(joined, Pattern.CASE_INSENSITIVE));
    }
}
