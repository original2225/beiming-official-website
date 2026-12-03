/**
 * 正文排版容器 —— 公告 / 更新日志 / 活动说明共用。
 *
 * 版式参考 Vercel、Linear 的 changelog 与 Stripe 文档：正文读起来像一篇文章，
 * 而不是一堆挤在面板里的行。三条硬指标写在下面，改样式时别动：
 *   · 正文宽 68ch —— 中文长文超过这个宽度，眼睛回到下一行时容易串行；
 *   · 行高 1.8 —— 中文没有西文的词间空白，行距要比西文排版更松；
 *   · 段距 1em —— 段落靠留白分组，不加分割线。
 *
 * 后端正文是纯文本，只带少量 Markdown 标记（# 标题、- 列表、``` 代码、![]() 图片、
 * [](), **粗体**, `行内代码`）。仓库里没有 markdown 依赖，也不该为四个页面引一个
 * 解析器，所以这里只实现这些标记的行级解析；未识别的写法按普通段落原样显示，
 * 不会吞字，也不会把 HTML 当富文本执行（所有内容都走 React 文本节点）。
 */
import type { ReactNode } from 'react'
import { cn } from '../../utils/cn'

interface ProseProps {
  /** 纯文本正文，支持上面列出的少量 Markdown 标记 */
  text?: string
  /** 需要调用方自己拼结构时用（例如更新日志的变更分组） */
  children?: ReactNode
  className?: string
}

type Block =
  | { kind: 'heading'; level: 2 | 3; text: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'list'; ordered: boolean; items: string[] }
  | { kind: 'quote'; text: string }
  | { kind: 'code'; code: string }
  | { kind: 'image'; alt: string; src: string }
  | { kind: 'rule' }

const FENCE = /^\s*```/
const HEADING = /^(#{1,6})\s+(.*)$/
const RULE = /^\s*([-*_])\1{2,}\s*$/
const IMAGE_ONLY = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/
const UNORDERED = /^\s*[-*+]\s+(.*)$/
const ORDERED = /^\s*\d+[.)]\s+(.*)$/
const QUOTE = /^\s*>\s?(.*)$/

/** 行级解析：把正文切成段落 / 标题 / 列表 / 代码块等块，一行只归一类 */
function parseBlocks(source: string): Block[] {
  const lines = source.replace(/\r\n?/g, '\n').split('\n')
  const blocks: Block[] = []
  let paragraph: string[] = []
  let list: { ordered: boolean; items: string[] } | null = null
  let fence: string[] | null = null

  const flushParagraph = () => {
    if (paragraph.length) {
      blocks.push({ kind: 'paragraph', text: paragraph.join('\n') })
      paragraph = []
    }
  }
  const flushList = () => {
    if (list) {
      blocks.push({ kind: 'list', ordered: list.ordered, items: list.items })
      list = null
    }
  }
  const flush = () => {
    flushParagraph()
    flushList()
  }

  for (const raw of lines) {
    // 代码块内部原样保留缩进和空行，先于其它规则判断，否则 ``` 里的 # 会被当标题
    if (fence) {
      if (FENCE.test(raw)) {
        blocks.push({ kind: 'code', code: fence.join('\n') })
        fence = null
      } else {
        fence.push(raw)
      }
      continue
    }
    if (FENCE.test(raw)) {
      flush()
      fence = []
      continue
    }
    if (!raw.trim()) {
      flush()
      continue
    }

    const heading = HEADING.exec(raw)
    if (heading) {
      flush()
      blocks.push({ kind: 'heading', level: heading[1].length <= 2 ? 2 : 3, text: heading[2].trim() })
      continue
    }

    if (RULE.test(raw)) {
      flush()
      blocks.push({ kind: 'rule' })
      continue
    }

    const image = IMAGE_ONLY.exec(raw)
    if (image) {
      flush()
      blocks.push({ kind: 'image', alt: image[1], src: image[2] })
      continue
    }

    const unordered = UNORDERED.exec(raw)
    const ordered = ORDERED.exec(raw)
    if (unordered || ordered) {
      flushParagraph()
      const isOrdered = Boolean(ordered)
      if (!list || list.ordered !== isOrdered) {
        flushList()
        list = { ordered: isOrdered, items: [] }
      }
      list.items.push((unordered?.[1] ?? ordered?.[1] ?? '').trim())
      continue
    }

    const quote = QUOTE.exec(raw)
    if (quote) {
      flush()
      blocks.push({ kind: 'quote', text: quote[1] })
      continue
    }

    // 普通文字：连续的几行合成一段，段内换行保留（whitespace-pre-line）
    flushList()
    paragraph.push(raw.trim())
  }

  if (fence) blocks.push({ kind: 'code', code: fence.join('\n') })
  flush()
  return blocks
}

/** 只放行 http(s)、站内绝对路径、锚点和相对路径，挡掉 javascript: 之类的协议 */
function safeHref(raw: string): string | null {
  const href = raw.trim()
  if (!href) return null
  if (/^https?:\/\//i.test(href) || href.startsWith('/') || href.startsWith('#')) return href
  // 相对路径（uploads/a.png）没有协议头，原文里的图片常是这种写法，不能当外链拦掉
  if (!href.startsWith('//') && !/^[a-z][a-z0-9+.-]*:/i.test(href)) return href
  return null
}

const INLINE = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = []
  let cursor = 0
  let index = 0

  for (const match of text.matchAll(INLINE)) {
    const start = match.index ?? 0
    if (start > cursor) nodes.push(text.slice(cursor, start))
    const token = match[0]
    const key = `${keyPrefix}-${index++}`

    if (token.startsWith('**')) {
      nodes.push(<strong key={key} className="font-semibold text-text-primary">{token.slice(2, -2)}</strong>)
    } else if (token.startsWith('`')) {
      nodes.push(<code key={key} className="rounded border border-rim bg-surface-light px-1.5 py-0.5 font-mono text-[0.9em] text-text-primary">{token.slice(1, -1)}</code>)
    } else {
      const link = /^\[([^\]]+)\]\(([^)\s]+)\)$/.exec(token)
      const href = link ? safeHref(link[2]) : null
      if (link && href) {
        const external = /^https?:\/\//i.test(href)
        nodes.push(
          <a
            key={key}
            href={href}
            target={external ? '_blank' : undefined}
            rel={external ? 'noreferrer noopener' : undefined}
            className="text-indigo underline decoration-indigo/40 underline-offset-4 transition-colors hover:decoration-indigo"
          >
            {link[1]}
          </a>,
        )
      } else {
        nodes.push(link ? link[1] : token)
      }
    }
    cursor = start + token.length
  }

  if (cursor < text.length) nodes.push(text.slice(cursor))
  return nodes
}

function renderBlock(block: Block, index: number): ReactNode {
  // 第一个块不加上间距：正文紧跟在标题分隔线后面，顶上再空一截会显得断开
  const first = index === 0
  const top = first ? 'mt-0' : undefined

  switch (block.kind) {
    case 'heading':
      return block.level === 2 ? (
        <h2 key={index} className={cn('mb-[0.6em] font-display text-xl tracking-wide text-text-primary', top ?? 'mt-[2em]')}>
          {renderInline(block.text, `h2-${index}`)}
        </h2>
      ) : (
        <h3 key={index} className={cn('mb-[0.4em] font-display text-base tracking-wide text-text-primary', top ?? 'mt-[1.6em]')}>
          {renderInline(block.text, `h3-${index}`)}
        </h3>
      )
    case 'paragraph':
      return (
        <p key={index} className={cn('whitespace-pre-line', top ?? 'my-[1em]')}>
          {renderInline(block.text, `p-${index}`)}
        </p>
      )
    case 'list': {
      const items = block.items.map((item, itemIndex) => (
        <li key={`${index}-${itemIndex}`}>{renderInline(item, `li-${index}-${itemIndex}`)}</li>
      ))
      const className = cn(
        'pl-6 space-y-[0.35em] marker:text-indigo',
        block.ordered ? 'list-decimal' : 'list-disc',
        top ?? 'my-[1em]',
      )
      return block.ordered
        ? <ol key={index} className={className}>{items}</ol>
        : <ul key={index} className={className}>{items}</ul>
    }
    case 'quote':
      return (
        <blockquote key={index} className={cn('border-l-2 border-indigo pl-4 text-text-muted', top ?? 'my-[1.5em]')}>
          {renderInline(block.text, `quote-${index}`)}
        </blockquote>
      )
    case 'code':
      return (
        <pre key={index} className="my-[1.5em] overflow-x-auto rounded-lg border border-rim bg-surface p-4 text-[0.85em] leading-[1.7]">
          <code className="font-mono text-text-primary">{block.code}</code>
        </pre>
      )
    case 'image': {
      const src = safeHref(block.src)
      if (!src) return null

      // 视频和图片共用 `![]()` 语法，按扩展名分流。
      // 让作者记两套写法没有意义 —— 他要传的是「一段内容」，不是「一个 img 标签」。
      // preload="metadata"：200 MB 的片子不能一进页面就开始下。
      if (/\.(mp4|webm|mov)(\?|#|$)/i.test(src)) {
        return (
          <figure key={index} className="my-[1.5em]">
            <video
              src={src}
              controls
              preload="metadata"
              playsInline
              className="h-auto w-full max-w-full rounded-lg border border-rim bg-black"
            />
            {block.alt && <figcaption className="mt-2 text-center text-xs text-text-muted">{block.alt}</figcaption>}
          </figure>
        )
      }

      return (
        <figure key={index} className="my-[1.5em]">
          <img src={src} alt={block.alt} loading="lazy" className="h-auto w-full max-w-full rounded-lg border border-rim" />
          {block.alt && <figcaption className="mt-2 text-center text-xs text-text-muted">{block.alt}</figcaption>}
        </figure>
      )
    }
    case 'rule':
      return <hr key={index} className="my-[2em] border-rim" />
  }
}

export function Prose({ text, children, className }: ProseProps) {
  const blocks = text ? parseBlocks(text) : []

  return (
    <div className={cn('max-w-[68ch] text-[0.9375rem] leading-[1.8] text-text-secondary', className)}>
      {children}
      {blocks.map(renderBlock)}
    </div>
  )
}
