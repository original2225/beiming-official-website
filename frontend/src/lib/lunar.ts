/**
 * 农历 / 节气 / 节日 —— 日历格子里的第二行小字。
 *
 * 只有「当天真是节气/节日」时才有值，平时退回农历日（初四、廿三）。
 * 法定节假日这里只认固定日期的几个（元旦/劳动/国庆），春节、清明、端午、中秋
 * 走农历和节气自然算出来；**不含调休**——调休每年国务院单独发文，写死会错，宁可少显示。
 */
import { Solar } from 'lunar-typescript'

export interface LunarInfo {
  /** 农历日：初一 / 十五 / 廿三 */
  dayText: string
  /** 农历月：冬月 / 腊月（只在初一显示，平时留空） */
  monthText: string
  /** 节气：当天正好是节气才有 */
  jieQi: string
  /** 农历节日：春节 / 元宵 / 端午 / 中秋 / 重阳 / 除夕 */
  lunarFestival: string
  /** 公历节日：元旦 / 劳动节 / 国庆 / 圣诞 / 情人 */
  solarFestival: string
}

/** 固定日期的法定节假日。春节/清明/端午/中秋 由农历与节气自然得到，不在这里重复。 */
const FIXED_HOLIDAYS: Record<string, string> = {
  '01-01': '元旦',
  '05-01': '劳动节',
  '10-01': '国庆节',
}

const cache = new Map<string, LunarInfo>()

/**
 * @param date `YYYY-MM-DD`
 */
export function lunarOf(date: string): LunarInfo {
  const hit = cache.get(date)
  if (hit) return hit

  const [year, month, day] = date.split('-').map((part) => Number(part))
  const solar = Solar.fromYmd(year, month, day)
  const lunar = solar.getLunar()

  const info: LunarInfo = {
    dayText: lunar.getDayInChinese(),
    // 初一是月首，写「腊月」比「初一」有信息量
    monthText: lunar.getDay() === 1 ? `${lunar.getMonthInChinese()}月` : '',
    jieQi: lunar.getJieQi() ?? '',
    lunarFestival: (lunar.getFestivals() ?? [])[0] ?? '',
    solarFestival: (solar.getFestivals() ?? [])[0] ?? '',
  }

  cache.set(date, info)
  return info
}

/** 纯农历日文本（初一/十五/廿三），节日与节气并存时补在下面一行 */
export function lunarDayText(date: string): string {
  const info = lunarOf(date)
  return info.monthText || info.dayText
}

/** 格子第二行优先显示哪一个：法定节假日 > 节气 > 农历节日 > 公历节日 > 农历日 */
export function mainLunarText(date: string): { text: string; kind: 'holiday' | 'jieqi' | 'festival' | 'day' } {
  const info = lunarOf(date)
  const fixed = FIXED_HOLIDAYS[date.slice(5)]
  if (fixed) return { text: fixed, kind: 'holiday' }
  if (info.jieQi && ['清明', '冬至'].includes(info.jieQi)) return { text: info.jieQi, kind: 'holiday' }
  if (info.jieQi) return { text: info.jieQi, kind: 'jieqi' }
  if (info.lunarFestival) return { text: info.lunarFestival, kind: 'holiday' }
  if (info.solarFestival) return { text: info.solarFestival, kind: 'festival' }
  return { text: info.monthText || info.dayText, kind: 'day' }
}
