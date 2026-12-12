/**
 * Markdown 工具条 —— 指南/公告/日历的正文编辑都用它。
 *
 * 之前正文是个纯 textarea，想写个二级标题只能自己敲 `## `，管理员也得背语法。
 * 这里只做「在光标处插语法」这一件事，不引第三方编辑器（体积和样式都难统一）。
 */
import type { RefObject } from 'react'

interface Props {
  /** 当前正文 */
  value: string
  onChange: (next: string) => void
  textareaRef: RefObject<HTMLTextAreaElement | null>
  /** 可选：插完图或链接下来要被聚焦的输入框 */
  disabled?: boolean
}

interface Action {
  key: string
  label: string
  title: string
  /** 有无选区时的不同写法 */
  apply: (selected: string, wrap: boolean) => string
  /** 光标落点：'inside' 落在插入内容中间，'end' 落在末尾 */
  caret?: 'inside' | 'end'
}

const ACTIONS: Action[] = [
  { key: 'h1', label: 'H1', title: '一级标题', apply: () => '\n# 标题\n' },
  { key: 'h2', label: 'H2', title: '二级标题', apply: () => '\n## 标题\n' },
  { key: 'h3', label: 'H3', title: '三级标题', apply: () => '\n### 标题\n' },
  { key: 'bold', label: 'B', title: '加粗', apply: (s, wrap) => (wrap ? `**${s}**` : '**粗体**') },
  { key: 'italic', label: 'I', title: '斜体', apply: (s, wrap) => (wrap ? `*${s}*` : '*斜体*') },
  { key: 'bullet', label: '• 列表', title: '无序列表', apply: (s) => (s ? s.split('\n').map((line) => `- ${line}`).join('\n') : '- 第一条\n- 第二条') },
  { key: 'ordered', label: '1. 编号', title: '有序列表', apply: (s) => (s ? s.split('\n').map((line, i) => `${i + 1}. ${line}`).join('\n') : '1. 第一步\n2. 第二步') },
  { key: 'quote', label: '❝', title: '引用', apply: (s) => (s ? s.split('\n').map((line) => `> ${line}`).join('\n') : '> 引用一段话') },
  { key: 'link', label: '链接', title: '插入链接', apply: (s, wrap) => (wrap ? `[${s}](https://)` : '[文字](https://)') },
  { key: 'image', label: '图片', title: '插入图片', apply: () => '![说明](https://)' },
  { key: 'table', label: '表格', title: '插入表格', apply: () => '\n| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |\n' },
  { key: 'code', label: '</>', title: '代码块', apply: (s) => (s ? `\n\`\`\`\n${s}\n\`\`\`\n` : '\n\`\`\`\n代码\n\`\`\`\n') },
]

export function MarkdownToolbar({ value, onChange, textareaRef, disabled }: Props) {
  const insert = (action: Action) => {
    const el = textareaRef.current
    if (!el) return
    const start = el.selectionStart ?? value.length
    const end = el.selectionEnd ?? value.length
    const selected = value.slice(start, end)
    const snippet = action.apply(selected, selected.length > 0)

    const next = value.slice(0, start) + snippet + value.slice(end)
    onChange(next)

    // 光标放到插入内容里，让人接着敲字，而不是又得手动找位置
    requestAnimationFrame(() => {
      el.focus()
      const inside = snippet.startsWith('**') || snippet.startsWith('*') || snippet.startsWith('[')
      const pos = inside && !selected ? start + 2 : start + snippet.length
      el.setSelectionRange(pos, pos)
    })
  }

  return (
    <div className="mb-1.5 flex flex-wrap gap-1">
      {ACTIONS.map((action) => (
        <button
          key={action.key}
          type="button"
          title={action.title}
          disabled={disabled}
          className="rounded-sm border border-rim px-1.5 py-0.5 text-[11.5px] text-text-secondary transition-colors hover:border-indigo hover:text-indigo disabled:opacity-40"
          onClick={() => insert(action)}
        >
          {action.label}
        </button>
      ))}
    </div>
  )
}
