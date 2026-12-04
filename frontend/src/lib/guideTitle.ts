/**
 * 指南标题里的装饰符号 → 站内线性图标。
 *
 * 指南的原始 markdown 标题里带着彩色 emoji（🌊 🎮 🚀 🌟），那是文档站搬过来时
 * 留下的写法。彩色 emoji 是系统字体画的，每台机器长得都不一样，跟水墨风完全两张皮 ——
 * 同一页里一半是赭石细线、一半是糖果色小图，看着就是"外来的东西"。
 *
 * 所以：认得的 emoji 换成同义的线性图标（跟随文字色，深浅主题都成立），
 * 不认得的原样留着 —— 宁可留着，也不要把作者写的信息悄悄删掉。
 */

export type GuideMark = 'waves' | 'gamepad' | 'rocket' | 'sparkles'

const EMOJI_TO_MARK: Record<string, GuideMark> = {
  '🌊': 'waves',
  '🎮': 'gamepad',
  '🚀': 'rocket',
  '🌟': 'sparkles',
}

/** 标题可能写两次同一个符号（「🌟 生电服审核流程 🌟」），图标只留一个。 */
export function splitGuideTitle(raw: string): { marks: GuideMark[]; text: string } {
  let text = raw ?? ''
  const marks: GuideMark[] = []
  for (const [emoji, mark] of Object.entries(EMOJI_TO_MARK)) {
    if (!text.includes(emoji)) continue
    if (!marks.includes(mark)) marks.push(mark)
    text = text.split(emoji).join('')
  }
  return { marks, text: text.replace(/\s{2,}/g, ' ').trim() }
}
