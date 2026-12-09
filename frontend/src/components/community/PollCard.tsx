import { useMemo, useState } from 'react'
import { cn } from '../../utils/cn'
import { type CommunityPoll, canVote } from '../../pages/community/communityAdapters'

interface PollCardProps {
  poll: CommunityPoll
  onVote: (optionIds: string[]) => Promise<void>
  /** 未登录时点投票 → 交给上层跳登录，而不是静默失败 */
  requireLogin?: () => void
  isAuthenticated: boolean
  busy?: boolean
}

/**
 * 投票卡片。2026-12-09 花蝉要的：帖子内嵌 / 独立页共用同一张卡。
 *
 * 四态都得处理，缺一个就会显示错东西：
 *  - 未投 + 进行中 → 可勾选（单选 radio / 多选 checkbox），票数可能全是 null
 *  - 已投 + 进行中 → 选项只读，highlight 我投的那几项，票数可见
 *  - 已结束 → 一律只读、票数全公开，按票数排序，标出最高项
 *  - 没开放（DRAFT）→ 只有发起人自己能看到这张卡，显示「还没开放」
 *
 * 票数用 null 代表「看不到」。别把 null 当 0 渲染成空条 —— 那是两件事，
 * 一个是「还没投所以不告诉你」，一个是「真的没人选」。
 */
export function PollCard({ poll, onVote, requireLogin, isAuthenticated, busy }: PollCardProps) {
  const [selected, setSelected] = useState<string[]>([])
  const votable = canVote(poll)
  const closed = poll.status !== 'OPEN'
  const revealed = poll.voteCount !== null

  const maxCount = useMemo(() => {
    const counts = poll.options.map((option) => option.voteCount ?? 0)
    return Math.max(1, ...counts)
  }, [poll.options])

  const topCount = useMemo(() => {
    const counts = poll.options.map((option) => option.voteCount ?? 0)
    return Math.max(0, ...counts)
  }, [poll.options])

  const toggle = (optionId: string) => {
    if (!votable) return
    if (!poll.multipleChoice) {
      setSelected([optionId])
      return
    }
    setSelected((prev) => {
      if (prev.includes(optionId)) return prev.filter((id) => id !== optionId)
      // 到上限就不再加了，但允许取消 —— 否则选满了还点得动会让人以为坏了
      if (prev.length >= poll.maxChoices) return prev
      return [...prev, optionId]
    })
  }

  const handleVote = async () => {
    if (!isAuthenticated) {
      requireLogin?.()
      return
    }
    if (selected.length < poll.minChoices || selected.length > poll.maxChoices) return
    await onVote(selected)
    setSelected([])
  }

  const canSubmit = votable && selected.length >= poll.minChoices && selected.length <= poll.maxChoices

  return (
    <section className="panel-ink p-card" aria-label="投票">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-base text-text-primary">{poll.title}</h3>
        <span className={cn(
          'shrink-0 rounded-full border px-2 py-0.5 text-[10px] tracking-wider',
          // 2026-12-09 实测：绿色系在浅纸上最高只有 3.99:1（jade-deep 3.87 / jade-ink 3.99），
          // 10px 小字达不到 AA。状态用深色文字 + 中性底，靠文字本身表意，不靠色相。
          poll.status === 'OPEN'
            ? 'border-jade/35 text-text-primary'
            : 'border-ink/20 text-text-secondary',
        )}>
          {poll.status === 'OPEN' ? '进行中' : poll.status === 'CLOSED' ? '已结束' : '未开放'}
        </span>
      </div>

      {poll.description && (
        <p className="mt-2 text-xs leading-relaxed text-text-secondary">{poll.description}</p>
      )}

      <ul className="mt-3 space-y-2">
        {poll.options.map((option) => {
          const mine = poll.myOptions.includes(option.optionId)
          const picked = selected.includes(option.optionId)
          const count = option.voteCount
          const width = count !== null ? Math.round((count / maxCount) * 100) : 0
          const leading = revealed && count !== null && count === topCount && topCount > 0

          return (
            <li key={option.optionId}>
              <button
                type="button"
                onClick={() => toggle(option.optionId)}
                disabled={!votable}
                aria-pressed={picked || mine}
                className={cn(
                  'relative w-full overflow-hidden rounded-lg border px-3 py-4 text-left',
                  'transition-colors duration-200',
                  votable
                    ? 'cursor-pointer border-ink/15 hover:border-indigo/45'
                    : 'cursor-default border-ink/10',
                  (picked || mine) && 'border-indigo/60',
                )}
              >
                {/* 票数条垫在文字下面。没公开票数时整条不画，别留一条空底让人误读 */}
                {count !== null && (
                  <span
                    aria-hidden
                    className={cn(
                      'absolute inset-y-0 left-0 origin-left',
                      mine ? 'bg-indigo/[0.14]' : 'bg-ink/[0.07]',
                    )}
                    style={{ width: `${width}%`, transition: 'width 428ms cubic-bezier(.4,0,.2,1)' }}
                  />
                )}
                <span className="relative flex items-center justify-between gap-3">
                  <span className="flex min-w-0 items-center gap-2">
                    <span
                      aria-hidden
                      className={cn(
                        'flex h-3.5 w-3.5 shrink-0 items-center justify-center border',
                        poll.multipleChoice ? 'rounded-[3px]' : 'rounded-full',
                        (picked || mine) ? 'border-indigo bg-indigo' : 'border-ink/30',
                      )}
                    >
                      {(picked || mine) && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                    </span>
                    <span className={cn(
                      'truncate text-sm',
                      leading ? 'font-medium text-text-primary' : 'text-text-primary',
                    )}>
                      {option.label}
                    </span>
                    {mine && <span className="shrink-0 text-[10px] text-indigo-ink">已选</span>}
                  </span>
                  <span className="shrink-0 font-display text-xs tabular-nums text-text-secondary">
                    {count !== null ? `${count} 票` : '投票后可见'}
                  </span>
                </span>
              </button>
              {option.description && (
                <p className="mt-1 pl-8 text-[11px] text-text-muted">{option.description}</p>
              )}
            </li>
          )
        })}
      </ul>

      <div className="mt-3 flex items-center justify-between gap-3">
        <p className="text-[11px] text-text-muted">
          {poll.multipleChoice
            ? `最多选 ${poll.maxChoices} 项${poll.minChoices > 1 ? `，至少 ${poll.minChoices} 项` : ''}`
            : '单选'}
          {revealed && poll.voteCount !== null && ` · 共 ${poll.voteCount} 人参与`}
          {!revealed && ' · 投票后可见结果'}
          {alreadyVotedHint(closed, poll.myOptions.length)}
        </p>
        {votable && (
          <button
            type="button"
            onClick={handleVote}
            disabled={!canSubmit || busy}
            className={cn(
              'shrink-0 rounded-full border px-4 py-1.5 text-xs transition-colors duration-200',
              canSubmit && !busy
                ? 'border-ochre/50 text-ochre hover:bg-ochre/10'
                : 'border-ink/15 text-text-muted cursor-not-allowed',
            )}
          >
            {busy ? '提交中…' : isAuthenticated ? '投票' : '登录后投票'}
          </button>
        )}
      </div>
    </section>
  )
}

/** 已投票但投票还开着时，在脚注里补一句「投过就不能改」，避免有人反复点。 */
function alreadyVotedHint(closed: boolean, myCount: number): string {
  if (closed || myCount === 0) return ''
  return ' · 已投，不能改'
}