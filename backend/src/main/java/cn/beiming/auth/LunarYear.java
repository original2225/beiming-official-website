package cn.beiming.auth;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;

/**
 * 农历年换算（2026-12-02，B 轮）。
 *
 * <p>账号展示 ID 的口径是「农历年的干支」，所以 {@code created_at} 落在春节（农历正月初一）
 * 之前的账号属于上一个农历年。2026 年 2 月 17 日是丙午年正月初一，因此 2026-02-16 注册的
 * 账号仍属乙巳年。
 *
 * <p>春节日期来自 {@code lunardate} 的农历表，范围 1980–2099，已与 2020–2028 的已知春节逐条核对。
 * 表外年份退回公历年：会有边界误差，但不会因为查不到就阻断注册——要往前支持到 1900 年补表即可，
 * 算法不用动。
 *
 * <p>迁移 {@code V26} 与 {@code scripts/backfill-public-id.sql} 里是同一张表、同一套算式，
 * 改这里必须同步改那两处，否则存量编号与新号会重号。
 */
final class LunarYear {

    private static final int FIRST_YEAR = 1980;

    /** 春节（农历正月初一）的公历日期，格式 {@code yyyyMMdd}；下标 = 年份 - FIRST_YEAR。 */
    private static final int[] SPRING_FESTIVAL = {
            19800216, 19810205, 19820125, 19830213, 19840202, 19850220, 19860209, 19870129, 19880217, 19890206,
            19900127, 19910215, 19920204, 19930123, 19940210, 19950131, 19960219, 19970207, 19980128, 19990216,
            20000205, 20010124, 20020212, 20030201, 20040122, 20050209, 20060129, 20070218, 20080207, 20090126,
            20100214, 20110203, 20120123, 20130210, 20140131, 20150219, 20160208, 20170128, 20180216, 20190205,
            20200125, 20210212, 20220201, 20230122, 20240210, 20250129, 20260217, 20270206, 20280126, 20290213,
            20300203, 20310123, 20320211, 20330131, 20340219, 20350208, 20360128, 20370215, 20380204, 20390124,
            20400212, 20410201, 20420122, 20430210, 20440130, 20450217, 20460206, 20470126, 20480214, 20490202,
            20500123, 20510211, 20520201, 20530219, 20540208, 20550128, 20560215, 20570204, 20580124, 20590212,
            20600202, 20610121, 20620209, 20630129, 20640217, 20650205, 20660126, 20670214, 20680203, 20690123,
            20700211, 20710131, 20720219, 20730207, 20740127, 20750215, 20760205, 20770124, 20780212, 20790202,
            20800122, 20810209, 20820129, 20830217, 20840206, 20850126, 20860214, 20870203, 20880124, 20890210,
            20900130, 20910218, 20920207, 20930127, 20940215, 20950205, 20960125, 20970212, 20980201, 20990121,
    };

    private LunarYear() {
    }

    /** 某个时刻所属的农历年（按 UTC 取日期，与库里 {@code created_at} 的存储口径一致）。 */
    static int of(Instant instant) {
        return of(instant.atZone(ZoneOffset.UTC).toLocalDate());
    }

    static int of(LocalDate date) {
        int year = date.getYear();
        int index = year - FIRST_YEAR;
        if (index < 0 || index >= SPRING_FESTIVAL.length) {
            return year;
        }
        int festival = SPRING_FESTIVAL[index];
        int today = year * 10000 + date.getMonthValue() * 100 + date.getDayOfMonth();
        return today < festival ? year - 1 : year;
    }

    /** 干支（甲子表公式，60 年一轮）。传的是**农历年**，不要传公历年。 */
    static String ganzhi(int lunarYear) {
        String stems = "甲乙丙丁戊己庚辛壬癸";
        String branches = "子丑寅卯辰巳午未申酉戌亥";
        return String.valueOf(stems.charAt(Math.floorMod(lunarYear - 4, 10)))
                + branches.charAt(Math.floorMod(lunarYear - 4, 12));
    }
}
