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

/**
 * 图标取值。
 *
 * 2026-12-09 花蝉：「现在的指南有点单调」「全物品使用指南应该对应仓库一类的，
 * 图标可以是箱子」。原先 16 种里，讲物品/仓库的落到 file，讲快捷键的落到 file，
 * 一章 23 条排下来还是一排同样的纸片。这里按「东西是什么」再补一档。
 */
export type GuideMark =
  | 'waves' | 'gamepad' | 'rocket' | 'sparkles'
  | 'info' | 'server' | 'package' | 'book' | 'file'
  | 'download' | 'ban' | 'coffee' | 'users' | 'pin' | 'zap' | 'archive'
  // 2026-12-09 新增：让「箱子」「键盘」「盾」这些各自有脸
  | 'boxes' | 'keyboard' | 'clipboard' | 'shield' | 'plug' | 'crosshair'
  | 'scroll' | 'landmark' | 'heart' | 'help' | 'refresh' | 'login'
  | 'compass' | 'map' | 'blocks'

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

/**
 * 正文标题（Prose 的 h2 / h3）只剥不换。
 *
 * 列表页的标题最多带 4 种符号，换成一枚线性图标还认得出是「水 / 手柄 / 火箭 / 闪光」。
 * 但 37 篇正文的标题行一共用了 47 种 emoji（📝📋⚠️📥🎉🎨⚡👻🌙🛡🚫🔍📦📁🔗🔑…），
 * 一篇文章里就有五六种糖果色小图并排 —— 那不是「图标系统」，是随手贴的贴纸，
 * 怎么也配不出水墨风。所以正文标题这一层统一剥掉，靠层级和章号区分，不加图标。
 *
 * 注意：剥离只影响**显示**。`id={anchorOf(block.text)}` 仍用原文算，
 * 后端 toc 给的 anchor 也是原文，两边才对得上（剥掉 emoji 后 anchor 就全错）。
 */
const DECOR_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu

export function stripGuideMarks(raw: string): string {
  return (raw ?? '')
    .replace(DECOR_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}
