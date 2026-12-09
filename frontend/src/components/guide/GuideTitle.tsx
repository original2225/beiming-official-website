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
import {
  Archive, Ban, Blocks, BookOpen, Boxes, ClipboardList, Coffee, Compass, Crosshair,
  Download, FileText, Gamepad2, Heart, HelpCircle, Info, Keyboard, Landmark, LogIn,
  Map as MapIcon, MapPin, Package, Plug, RefreshCw, Rocket, ScrollText, Server,
  ShieldCheck, Sparkles, Users, Waves, Zap,
} from 'lucide-react'
import { splitGuideTitle, type GuideMark } from '../../lib/guideTitle'

const MARK_ICON = {
  waves: Waves,
  gamepad: Gamepad2,
  rocket: Rocket,
  sparkles: Sparkles,
  info: Info,
  server: Server,
  package: Package,
  book: BookOpen,
  file: FileText,
  download: Download,
  ban: Ban,
  coffee: Coffee,
  users: Users,
  pin: MapPin,
  zap: Zap,
  archive: Archive,
  // 2026-12-09：按「东西是什么」分得更细，见 lib/guideTitle.ts 的 GuideMark
  boxes: Boxes,
  keyboard: Keyboard,
  clipboard: ClipboardList,
  shield: ShieldCheck,
  plug: Plug,
  crosshair: Crosshair,
  scroll: ScrollText,
  landmark: Landmark,
  heart: Heart,
  help: HelpCircle,
  refresh: RefreshCw,
  login: LogIn,
  compass: Compass,
  map: MapIcon,
  blocks: Blocks,
} as const

interface Props {
  raw: string
  /**
   * 标题里没有 emoji 时用的图标。
   * 列表里必须**每条都有**图标或**都没有**，只有一半有就是花哒哒的（花蝉 17:55）。
   */
  fallbackMark?: GuideMark
  /** 标题文字部分的额外 class（字号、颜色、hover 等） */
  className?: string
  /** 整行的额外 class（换行、间距） */
  rowClassName?: string
  /** 共享元素过渡需要挂在标题元素上的 style */
  style?: CSSProperties
  /**
   * 给图标套一个方形底块（列表页用）。
   *
   * 2026-12-09：同色同尺寸的裸线条图标排成一列时，扫视起来「看起来都一样」；
   * 套个浅底方块，图标才像个类别标记。详情页不加，那里标题要干净。
   */
  iconBox?: boolean
  as?: 'p' | 'h1' | 'span'
}

export function GuideTitle({ raw, fallbackMark, className = '', rowClassName = '', style, iconBox = false, as = 'p' }: Props) {
  const parsed = splitGuideTitle(raw)
  const text = parsed.text
  // 传了 fallbackMark 就**只用它**：否则同一章里会出现「章节图标 + 波浪 + 火箭」混排，
  // 比原来只有一半有图标更乱（花蝉 17:55 要的是「要不都有、要不都没有」）。
  const marks = fallbackMark ? [fallbackMark] : parsed.marks
  const Tag = as

  if (marks.length === 0) {
    return (
      <Tag style={style} className={className}>
        {raw}
      </Tag>
    )
  }

  return (
    <Tag style={style} className={`flex ${iconBox ? 'items-center gap-2.5' : 'items-start gap-1.5'} ${rowClassName}`}>
      {iconBox ? (
        <span
          aria-hidden="true"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-ink/[0.055]"
        >
          {marks.map((mark: GuideMark) => {
            const Icon = MARK_ICON[mark]
            return (
              <Icon
                key={mark}
                style={{ width: 15, height: 15, strokeWidth: 1.7, color: 'var(--color-ochre-ink)' }}
              />
            )
          })}
        </span>
      ) : (
        <span className="mt-[0.15em] flex shrink-0 items-center gap-1">
          {marks.map((mark: GuideMark) => {
            const Icon = MARK_ICON[mark]
            return <Icon key={mark} className="guide-mark" aria-hidden="true" />
          })}
        </span>
      )}
      <span className={className}>{text}</span>
    </Tag>
  )
}
