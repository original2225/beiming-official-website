/**
 * 状态流转面板 —— 活动 / 资源 / 指南 / 公告 / 日历事件共用。
 *
 * 抽它的原因：这几个模块每个抽屉里都在重写同一套东西
 * （顶部 reason 输入 + 按状态给按钮组 + 审核类动作要意见 + 错误提示），
 * 改一次交互要改五处。
 *
 * 这个组件不自己发请求、也不存状态：actions 由调用方按当前状态算好，
 * 点了哪个按钮通过 onAction(key) 回到调用方，reason / opinion 都由父级受控。
 */
import type { ReactNode } from 'react'

export type TransitionAction = {
  key: string
  label: string
  tone?: 'primary' | 'danger'
  /** 审核类动作：需要在提交前填审核意见 */
  needOpinion?: boolean
}

interface Props {
  /** 当前状态的中文名，用来告诉用户自己站在哪一步 */
  statusLabel: string
  actions: TransitionAction[]
  /** 有的模块（活动）后端 transition 不收 reason，传 false 就不渲染这一栏 */
  reasonRequired?: boolean
  reason?: string
  onReasonChange?: (value: string) => void
  reasonPlaceholder?: string
  opinion?: string
  onOpinionChange?: (value: string) => void
  busy?: boolean
  error?: string | null
  notice?: string | null
  onAction: (key: string) => void
  /** 面板底部的一句说明，默认提示会进审计 */
  hint?: string
  /** 额外内容，比如资源抽屉里的版本区 */
  children?: ReactNode
}

function buttonClass(tone: TransitionAction['tone']): string {
  if (tone === 'danger') {
    return 'rounded-sm border border-oxblood/50 px-3 py-1 text-[12.5px] text-oxblood disabled:opacity-40'
  }
  if (tone === 'primary') {
    return 'btn-ink px-3 py-1 text-[12.5px] disabled:opacity-40'
  }
  return 'rounded-sm border border-rim px-3 py-1 text-[12.5px] text-text-secondary hover:border-indigo hover:text-indigo disabled:opacity-40'
}

export function StatusTransitionPanel({
  statusLabel,
  actions,
  reasonRequired = true,
  reason = '',
  onReasonChange,
  reasonPlaceholder = '例如：补齐内容 / 审核通过',
  opinion,
  onOpinionChange,
  busy = false,
  error,
  notice,
  onAction,
  hint = '每次操作都会带上操作理由进审计，写清楚为什么这么改。',
  children,
}: Props) {
  const needsOpinion = actions.some((action) => action.needOpinion)

  return (
    <div className="space-y-5">
      {reasonRequired && (
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">操作理由（必填）</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
            value={reason}
            onChange={(event) => onReasonChange?.(event.target.value)}
            placeholder={reasonPlaceholder}
          />
        </label>
      )}

      {error && (
        <p className="rounded-sm border border-oxblood/40 px-2 py-1.5 text-[12.5px] text-oxblood">{error}</p>
      )}
      {notice && <p className="text-[12.5px] text-jade">{notice}</p>}

      <section>
        <h3 className="mb-2 text-[11px] tracking-[0.14em] text-text-muted">状态流转 · {statusLabel}</h3>
        {needsOpinion && (
          <input
            className="mb-2 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
            value={opinion ?? ''}
            onChange={(event) => onOpinionChange?.(event.target.value)}
            placeholder="审核意见（审核类动作必填）"
          />
        )}
        <div className="flex flex-wrap gap-2">
          {actions.map((action) => (
            <button
              key={action.key}
              type="button"
              disabled={busy}
              className={buttonClass(action.tone)}
              onClick={() => onAction(action.key)}
            >
              {action.label}
            </button>
          ))}
          {actions.length === 0 && (
            <p className="text-[12.5px] text-text-muted">当前状态没有可执行的动作。</p>
          )}
        </div>
        {hint && <p className="mt-2 text-[11.5px] leading-relaxed text-text-muted">{hint}</p>}
      </section>

      {children}
    </div>
  )
}
