/**
 * 列表条目下面的那一句介绍。
 *
 * 列表页的 `summary` 多半就是正文首段，直接 `line-clamp-2` 会切在半句上
 * （「…能有效提升启动速度、模组兼容性与整体流畅度（尤其是大型模组包」），
 * 读者看到的是断头话，比没有还难看。
 *
 * 口径：**只给完整的第一句**，宁可少给一句也不给半句。取到第一个句末标点为止；
 * 整段没有标点或第一句就超长，才硬截并补省略号。
 */
const DECOR = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu

export function leadSentence(raw: string, max = 60): string {
  // 摘要里也可能夹着 emoji（「🚫 禁止作弊：…」），一并清掉
  const text = (raw ?? '').replace(DECOR, '').replace(/\s+/g, ' ').trim()
  if (!text) return ''
  const m = /^[\s\S]*?[。！？!?]/.exec(text)
  const sentence = (m ? m[0] : text).trim()
  // 罗列式的摘要（「群内机器人 群管理 群工具人 群面包人 …」）不是句子，摆出来读者也读不出意思
  const parts = sentence.split(/\s+/).filter(Boolean)
  if (parts.length >= 4 && parts.every((p) => p.length <= 8)) return ''
  if (sentence.length <= max) return sentence
  return `${sentence.slice(0, max).replace(/[，、；：,;:]$/, '')}…`
}
