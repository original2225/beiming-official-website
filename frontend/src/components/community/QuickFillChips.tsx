/**
 * 快捷填入短语条 —— 审核表单里减少手打。
 *
 * 花蝉 2026-12-09：处理说明、审核意见这类每次都要打字，给成「点一下就填进去，
 * 最后一项『其他』留给自己写」的选择题形式。
 *
 * 行为：
 * - 点普通短语 → 把整句填进对应输入框（替换当前内容，不是追加，避免前后矛盾）。
 * - 点「其他」→ 清空输入框并聚焦，让用户自己写；已经空着也照样聚焦。
 */

interface QuickFillChipsProps {
  options: string[]
  onPick: (value: string) => void
  onCustom: () => void
  /** 当前输入框内容，用来高亮「正选中哪一条」 */
  value?: string
  disabled?: boolean
}

export function QuickFillChips({ options, onPick, onCustom, value, disabled }: QuickFillChipsProps) {
  const customActive = value !== undefined && value.trim() !== '' && !options.includes(value)
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = value === option
        return (
          <button
            key={option}
            type="button"
            onClick={() => onPick(option)}
            disabled={disabled}
            aria-pressed={active}
            className={`rounded-sm border px-2 py-1 text-left text-xs leading-snug transition-colors disabled:opacity-40 ${
              active
                ? 'border-ochre text-ochre bg-ochre/10'
                : 'border-rim text-text-secondary hover:border-ochre hover:text-ochre'
            }`}
          >
            {option}
          </button>
        )
      })}
      <button
        type="button"
        onClick={onCustom}
        disabled={disabled}
        aria-pressed={customActive}
        className={`rounded-sm border px-2 py-1 text-left text-xs leading-snug transition-colors disabled:opacity-40 ${
          customActive
            ? 'border-ochre text-ochre bg-ochre/10'
            : 'border-dashed border-rim text-text-muted hover:border-ochre hover:text-ochre'
        }`}
      >
        其他（自己写）
      </button>
    </div>
  )
}
