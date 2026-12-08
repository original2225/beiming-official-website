import { useRef, type ReactNode } from 'react'

/**
 * 话题标签的正则：`#` 后面跟一串「不是空白、不是 #、不是标点」的字符，最多 24 字。
 * 24 是后端 looseStringList 的硬上限（超了整帖 400），前端必须在抽取时就过滤掉。
 * 中文、英文、数字都算话题字符；中英文标点作为话题终止符。
 */
const TOPIC_SOURCE = String.raw`#([^\s#，。！？、；：""''（）【】《》,.!?;:'"()\[\]{}]{1,24})`

/** 从一段纯文本里抽出去重后的话题（不含 #），最多 limit 个。 */
export function extractTopics(text: string, limit = 8): string[] {
  const re = new RegExp(TOPIC_SOURCE, 'g')
  const seen = new Set<string>()
  const out: string[] = []
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    const tag = match[1].trim()
    if (!tag) continue
    const key = tag.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(tag)
    if (out.length >= limit) break
  }
  return out
}

/**
 * 把正文拆成「普通文字 / 话题」两种片段，交给镜像层渲染。
 * 用 key 数组而不是 HTML 字符串，避免 XSS。
 */
function renderSegments(text: string): ReactNode[] {
  const re = new RegExp(TOPIC_SOURCE, 'g')
  const nodes: ReactNode[] = []
  let last = 0
  let index = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(text)) !== null) {
    if (match.index > last) nodes.push(text.slice(last, match.index))
    nodes.push(
      <span key={`t${index++}`} className="text-ochre-ink">
        {match[0]}
      </span>,
    )
    last = match.index + match[0].length
  }
  if (last < text.length) nodes.push(text.slice(last))
  return nodes
}

interface TopicHighlightTextareaProps {
  value: string
  onChange: (value: string) => void
  placeholder?: string
  maxLength?: number
  rows?: number
  disabled?: boolean
  ariaLabel?: string
}

/**
 * 正文编辑区：底层镜像 div 把 `#话题` 染成赭石色，上层 textarea 文字透明只留光标。
 * 两层必须字体、字号、行高、padding、border 宽度完全一致，否则文字会错位。
 */
export function TopicHighlightTextarea({
  value,
  onChange,
  placeholder,
  maxLength,
  rows = 14,
  disabled,
  ariaLabel,
}: TopicHighlightTextareaProps) {
  const mirrorRef = useRef<HTMLDivElement>(null)

  // 两侧共用的排版尺寸，任何一项不同都会错位
  const shared = 'w-full px-3 py-2 text-sm font-sans leading-6 whitespace-pre-wrap break-words'

  return (
    <div className="relative">
      <div
        ref={mirrorRef}
        aria-hidden="true"
        className={`absolute inset-0 overflow-hidden border border-transparent pointer-events-none text-text-primary ${shared}`}
      >
        {renderSegments(value)}
        {/* 末尾补一个占位字符，防止最后一行恰好是空行时高度塌陷 */}
        {'\u200b'}
      </div>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        rows={rows}
        maxLength={maxLength}
        disabled={disabled}
        onScroll={(event) => {
          if (mirrorRef.current) mirrorRef.current.scrollTop = event.currentTarget.scrollTop
        }}
        className={`relative bg-transparent text-transparent caret-text-primary selection:bg-indigo/30 border border-ink-600 outline-none focus:border-indigo resize-y ${shared}`}
        style={{ caretColor: 'var(--color-text-primary)' }}
      />
    </div>
  )
}
