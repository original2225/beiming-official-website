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
import { useState, type ReactNode } from 'react'
import { cn } from '../../utils/cn'
import { stripGuideMarks } from '../../lib/guideTitle'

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
  | { kind: 'table'; header: string[]; rows: string[][] }
  | { kind: 'embed'; src: string; title: string }
  | { kind: 'rule' }

const FENCE = /^\s*```/
const HEADING = /^(#{1,6})\s+(.*)$/
const RULE = /^\s*([-*_])\1{2,}\s*$/
const IMAGE_ONLY = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)\s*$/
const UNORDERED = /^\s*[-*+]\s+(.*)$/
// 原文档站里大量「1.必须遵守」这种数字后不带空格的写法，
// 强制要求空格会把整段列表降级成普通段落。
const ORDERED = /^\s*\d+[.)]\s*(.+)$/
const QUOTE = /^\s*>\s?(.*)$/
const TABLE_ROW = /^\s*\|(.+)\|\s*$/
const TABLE_SEP = /^\s*\|?[\s:-]*-[\s:|-]*\|?\s*$/
const EMBED = /^\[\[embed:([^\]]+)\]\]$/

/**
 * 把文档站原稿里的少量 HTML 降级成 Markdown。
 *
 * 原稿是 VitePress 写的，里面混着 `<center>`、`<div align>`、`<br>`、`<img>`
 * 和 B 站 `<iframe>`。不做这层，页面上会原样露出标签。
 *
 * 只处理已知的几种标签，不做通用 HTML 解析 —— 这里的输入是我们自己的文档，
 * 不是用户提交的任意 HTML，没必要为了通用性引入解析器和 XSS 面。
 */
function normalizeSource(source: string): string {
  let out = source.replace(/\r\n?/g, '\n')

  // 代码块里的 HTML 是内容，不是标记，先整体摘出来占位
  const fences: string[] = []
  out = out.replace(/```[\s\S]*?```/g, (m) => {
    fences.push(m)
    return `\u0000FENCE${fences.length - 1}\u0000`
  })

  // VitePress 的 ::: tip / ::: danger 容器 → 引用块，保留标题与正文
  out = out.replace(/^:::\s*([a-zA-Z-]*)\s*(.*)$\n([\s\S]*?)^:::\s*$/gm, (_m, kind, label, inner) => {
    const name = (label || '').trim() || ({ tip: '提示', warning: '注意', danger: '注意', info: '说明' } as Record<string, string>)[kind] || ''
    const lines = inner.trim().split('\n').filter((l: string) => l.trim() !== '')
    const head = name ? [`> **${name}**`, '>'] : []
    return ['', ...head, ...lines.map((l: string) => `> ${l}`), ''].join('\n')
  })

  // B 站等播放器 → 单独的 embed 行，交给渲染层做白名单嵌入
  out = out.replace(/<iframe[^>]*src=["']([^"']+)["'][^>]*>\s*<\/iframe>/gi,
    (_m, src) => `\n[[embed:${src}]]\n`)

  // 内联图片标签 → 图片语法（顺手取 alt）
  out = out.replace(/<img[^>]*?src=["']([^"']+)["'][^>]*?>/gi, (_m, src) => `![](${src})`)

  out = out.replace(/<br\s*\/?>/gi, '\n')
  out = out.replace(/<\/?center[^>]*>/gi, '')
  out = out.replace(/<\/?div[^>]*>/gi, '')
  out = out.replace(/<\/?(?:span|small|sub|sup|p|b|i|strong|u|font)[^>]*>/gi, '')
  out = out.replace(/<hr\s*\/?>/gi, '\n---\n')
  // 标题标签换算成 Markdown 标题，别让 <h3> 这种直接露出来
  out = out.replace(/<h([1-6])[^>]*>([\s\S]*?)<\/h\1>/gi, (_m, lv, txt) => `\n${'#'.repeat(Number(lv))} ${txt.trim()}\n`)

  out = out.replace(/\u0000FENCE(\d+)\u0000/g, (_m, i) => fences[Number(i)] ?? '')
  return out
}

/** 行级解析：把正文切成段落 / 标题 / 列表 / 代码块等块，一行只归一类 */
function parseBlocks(source: string): Block[] {
  const lines = normalizeSource(source).split('\n')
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

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const raw = lines[lineIndex]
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

    // 表格：首行是表头，第二行是 |---| 分隔，后续直到不匹配为止都是数据行
    if (TABLE_ROW.test(raw) && lineIndex + 1 < lines.length && TABLE_SEP.test(lines[lineIndex + 1])) {
      flush()
      const splitCells = (line: string) =>
        line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
      const header = splitCells(raw)
      const rows: string[][] = []
      lineIndex += 2
      while (lineIndex < lines.length && TABLE_ROW.test(lines[lineIndex])) {
        rows.push(splitCells(lines[lineIndex]))
        lineIndex += 1
      }
      lineIndex -= 1
      blocks.push({ kind: 'table', header, rows })
      continue
    }

    const embed = EMBED.exec(raw.trim())
    if (embed) {
      flush()
      blocks.push({ kind: 'embed', src: embed[1], title: '' })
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
  // 协议相对地址（//music.163.com/…）在 https 页面里等价 https:。
  // 文档站原稿里的嵌入几乎全是这种写法，先补协议再判，否则整块会被当成非法丢掉。
  if (href.startsWith('//')) return `https:${href}`
  if (/^https?:\/\//i.test(href) || href.startsWith('/') || href.startsWith('#')) return href
  // 相对路径（uploads/a.png）没有协议头，原文里的图片常是这种写法，不能当外链拦掉
  if (!/^[a-z][a-z0-9+.-]*:/i.test(href)) return href
  return null
}

const INLINE = /(\*\*[^*]+\*\*|~~[^~]+~~|`[^`]+`|\[[^\]]+\]\([^)\s]+\))/g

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
    } else if (token.startsWith('~~')) {
      nodes.push(<del key={key} className="text-text-muted">{token.slice(2, -2)}</del>)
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
            {link[1].replace(/[`*_~]/g, '')}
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

/**
 * 网易云外链播放器 —— 文档站原稿里是用 `auto=1` 的裸 iframe 塞在正文中间的，
 * 86px 高的控件带着网易云自己的配色，跟页面完全不像一套东西，还压着正文。
 * 这里默认只留一条「配乐」，点开才挂 iframe：省一次第三方请求，
 * 也让配乐退回脚注的位置，不跟正文抢注意力。
 * 控件仍是官方 iframe —— 音频直链不开放，自建播放器等于盗链。
 */
function MusicStrip({ src, className }: { src: string; className?: string }) {
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <div className={cn('w-full', className)}>
        <button type="button" onClick={() => setOpen(true)} className="group inline-flex items-center gap-1.5 py-1 text-left">
          <span aria-hidden className="text-[13px] leading-none text-ochre/70">♪</span>
          <span className="text-xs text-text-muted underline decoration-dotted underline-offset-4 transition-colors group-hover:text-ochre">
            配乐
          </span>
        </button>
      </div>
    )
  }

  return (
    <div className={cn('w-[330px] max-w-full', className)}>
      <iframe
        src={src}
        title="页面配乐"
        height={86}
        frameBorder={0}
        allow="autoplay; encrypted-media"
        loading="lazy"
        className="block w-full border border-rim"
      />
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="mt-1 text-[11px] text-text-muted transition-colors hover:text-ochre"
      >
        收起
      </button>
    </div>
  )
}

function renderBlock(block: Block, index: number): ReactNode {
  // 第一个块不加上间距：正文紧跟在标题分隔线后面，顶上再空一截会显得断开
  const first = index === 0
  const top = first ? 'mt-0' : undefined

  switch (block.kind) {
    case 'heading':
      return block.level === 2 ? (
        <h2
          key={index}
          id={anchorOf(block.text)}
          className={cn('mb-[0.6em] font-display text-xl tracking-wide text-text-primary', top ?? 'mt-[2em]')}
        >
          {renderInline(stripGuideMarks(block.text), `h2-${index}`)}
        </h2>
      ) : (
        <h3
          key={index}
          id={anchorOf(block.text)}
          className={cn('mb-[0.4em] font-display text-base tracking-wide text-text-primary', top ?? 'mt-[1.6em]')}
        >
          {renderInline(stripGuideMarks(block.text), `h3-${index}`)}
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
    case 'quote': {
      // 引用块内也可能包含 `- 列表项`（例如 ::: tip 里套的问卷入口清单）
      const qList = /^\s*[-*+]\s+(.*)$/.exec(block.text)
      if (qList) {
        return (
          <blockquote key={index} className={cn('border-l-2 border-indigo pl-4 text-text-secondary', top ?? 'my-[0.5em]')}>
            <span className="mr-2 text-indigo" aria-hidden>•</span>
            {renderInline(qList[1].trim(), `quote-${index}`)}
          </blockquote>
        )
      }
      if (!block.text.trim()) return null
      return (
        <blockquote key={index} className={cn('border-l-2 border-indigo pl-4 text-text-muted', top ?? 'my-[1.5em]')}>
          {renderInline(block.text, `quote-${index}`)}
        </blockquote>
      )
    }
    case 'code':
      return (
        <pre key={index} className="my-[1.5em] overflow-x-auto rounded-lg border border-rim bg-surface p-4 text-[0.85em] leading-[1.7]">
          <code className="font-mono text-text-primary">{block.code}</code>
        </pre>
      )
    case 'table': {
      return (
        <div key={index} className={cn('overflow-x-auto', top ?? 'my-[1.5em]')}>
          <table className="w-full border-collapse text-[0.9em]">
            <thead>
              <tr>
                {block.header.map((cell, ci) => (
                  <th key={ci} className="border border-rim bg-surface-light px-3 py-2 text-left font-semibold text-text-primary">
                    {renderInline(cell, `th-${index}-${ci}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {block.rows.map((row, ri) => (
                <tr key={ri}>
                  {block.header.map((_h, ci) => (
                    <td key={ci} className="border border-rim px-3 py-2 align-top">
                      {renderInline(row[ci] ?? '', `td-${index}-${ri}-${ci}`)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )
    }
    case 'embed': {
      // 只放行已知播放器域名。原稿里嵌的是 B 站和网易云，其余一律退化成普通链接，
      // 免得一篇文档把任意站点塞进 iframe。
      const src = safeHref(block.src)
      if (!src) return null
      // 音乐和视频是两种东西：视频按 16:9 铺开，音乐只要一条细条，别让 86px 的
      // 播放器在正文中间挖一个洞。域名只认官方外链播放器。
      if (/^https:\/\/music\.163\.com\//i.test(src)) {
        return <MusicStrip key={index} src={src} className={top ?? 'my-[1.2em]'} />
      }
      const allowed = /^https:\/\/(player\.bilibili\.com|www\.youtube\.com|player\.vimeo\.com)\//i.test(src)
      if (!allowed) {
        return (
          <p key={index} className={cn(top ?? 'my-[1em]')}>
            <a href={src} target="_blank" rel="noreferrer noopener" className="text-indigo underline decoration-indigo/40 underline-offset-4">
              {src}
            </a>
          </p>
        )
      }
      return (
        <div key={index} className={cn('aspect-video w-full overflow-hidden rounded-lg border border-rim', top ?? 'my-[1.5em]')}>
          <iframe
            src={src}
            title={block.title || 'embedded video'}
            allowFullScreen
            loading="lazy"
            sandbox="allow-scripts allow-same-origin allow-presentation"
            className="h-full w-full"
          />
        </div>
      )
    }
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

/**
 * 标题锚点：与后端 `GuideModule.deriveToc` 用同一套清洗规则
 * （去掉链接语法只留文字、去掉 `* _ \``、去掉 HTML 标签）。
 * 两边必须是同一份字符串，章节列表的 `#` 跳转才对得上。
 */
export function anchorOf(text: string): string {
  return text
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/<[^>]+>/g, '')
    .trim()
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
