/**
 * 指南标题 — 把标题里遗留的彩色 emoji 换成站内线性图标。
 *
 * 直接用 `{title}` 渲染的话，🌊 🎮 🚀 🌟 会由系统 emoji 字体画出来：
 * 每台机器长得不一样、颜色不受主题控制，跟水墨风完全是两张皮。
 * 换成 lucide 线性图标后跟随文字色，深色 / 纸面主题都成立。
 *
 * 认不出的 emoji 原样保留 —— 宁可留着，也不要把作者写进去的信息悄悄删掉。
 */
import type { CSSProperties } from 'react'
import { Gamepad2, Rocket, Sparkles, Waves } from 'lucide-react'
import { splitGuideTitle, type GuideMark } from '../../lib/guideTitle'

const MARK_ICON = {
  waves: Waves,
  gamepad: Gamepad2,
  rocket: Rocket,
  sparkles: Sparkles,
} as const

interface Props {
  raw: string
  /** 标题文字部分的额外 class（字号、颜色、hover 等） */
  className?: string
  /** 整行的额外 class（换行、间距） */
  rowClassName?: string
  /** 共享元素过渡需要挂在标题元素上的 style */
  style?: CSSProperties
  as?: 'p' | 'h1' | 'span'
}

export function GuideTitle({ raw, className = '', rowClassName = '', style, as = 'p' }: Props) {
  const { marks, text } = splitGuideTitle(raw)
  const Tag = as

  if (marks.length === 0) {
    return (
      <Tag style={style} className={className}>
        {raw}
      </Tag>
    )
  }

  return (
    <Tag style={style} className={`flex items-start gap-1.5 ${rowClassName}`}>
      <span className="mt-[0.15em] flex shrink-0 items-center gap-1">
        {marks.map((mark: GuideMark) => {
          const Icon = MARK_ICON[mark]
          return <Icon key={mark} className="guide-mark" aria-hidden="true" />
        })}
      </span>
      <span className={className}>{text}</span>
    </Tag>
  )
}
