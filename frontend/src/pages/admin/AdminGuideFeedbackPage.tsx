/**
 * 指南修正建议处理台。
 *
 * 用户在看指南时能提「内容过时 / 链接失效 / 步骤不清楚」这类建议，走的是
 * `POST /guides/articles/{id}/feedback`，落成一条 OPEN 记录。这里负责处理它们：
 * 采纳（RESOLVED）或忽略（IGNORED），两个动作都会回执给提建议的人 ——
 * 提完没人回，下次就没人再提了。
 *
 * 每条处理都必须填 `reason`（审计）和可选的处理说明（会原样进回执正文）。
 */

import { useCallback, useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'
import {
  applyGuideFeedback,
  ignoreGuideFeedback,
  listGuideFeedback,
  resolveGuideFeedback,
  type GuideFeedbackItem,
} from '../../api/modules/guideAdmin'

const TYPE_LABELS: Record<string, string> = {
  HELPFUL: '有用',
  NOT_HELPFUL: '没帮上忙',
  OUTDATED: '内容过时',
  BROKEN_LINK: '链接失效',
  UNCLEAR_STEP: '步骤不清楚',
  WRONG_COMMAND: '命令写错',
  OTHER: '其他',
}

const STATUS_LABELS: Record<string, string> = {
  OPEN: '待处理',
  RESOLVED: '已采纳',
  IGNORED: '已忽略',
}

/** 把接口错误翻成人话。`describeApiError` 收的是错误码，不是异常对象。 */
function describeError(error: unknown): string {
  if (error instanceof ApiError) return describeApiError(error.code, error.message)
  return '请求失败，请稍后重试。'
}

export function AdminGuideFeedbackPage() {
  const [items, setItems] = useState<GuideFeedbackItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [onlyOpen, setOnlyOpen] = useState(true)

  const [activeId, setActiveId] = useState<string | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await listGuideFeedback({ pageSize: 100, status: onlyOpen ? 'OPEN' : undefined })
      setItems(page.items ?? [])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setLoading(false)
    }
  }, [onlyOpen])

  useEffect(() => {
    void load()
  }, [load])

  const process = async (item: GuideFeedbackItem, action: 'resolve' | 'ignore' | 'apply') => {
    if (!reason.trim()) {
      setError('处理需要填写原因，这条原因会进审计记录。')
      return
    }
    setBusy(true)
    setError(null)
    setNotice(null)
    try {
      if (action === 'apply') {
        // 应用修改稿走的是文章的 patch 流程：版本号 +1、留审计、7 天内可撤回。
        await applyGuideFeedback(item.feedbackId, {
          reason: reason.trim(),
          resolutionNote: note.trim() || undefined,
        })
      } else if (action === 'resolve') {
        await resolveGuideFeedback(item.feedbackId, reason.trim(), note.trim() || undefined)
      } else {
        await ignoreGuideFeedback(item.feedbackId, reason.trim(), note.trim() || undefined)
      }
      setNotice(
        action === 'apply'
          ? '已把修改稿应用成新版本，可在该指南的版本记录里撤回。'
          : action === 'resolve'
            ? '已采纳，提建议的人会收到一条回执。'
            : '已忽略，提建议的人也会收到一条回执。',
      )
      setActiveId(null)
      setReason('')
      setNote('')
      await load()
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageLayout variant="admin">
      <h1 className="font-display text-2xl text-indigo mb-2 flex items-center gap-2">
        <Seal text="议" />
        指南修正建议
      </h1>
      <p className="text-sm text-text-muted mb-4">
        玩家在看指南时提的修改意见都汇总在这里。采纳或忽略都会回执给提建议的人。
      </p>
      <InkStroke className="mb-4" />

      <div className="panel-ink mb-4 flex flex-wrap items-center gap-3 p-3">
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          <input type="checkbox" checked={onlyOpen} onChange={(event) => setOnlyOpen(event.target.checked)} />
          只看待处理
        </label>
        <button
          className="border border-rim px-4 py-2 text-sm text-ochre hover:border-ochre"
          onClick={() => void load()}
        >
          刷新
        </button>
        <span className="text-xs text-text-muted">共 {items.length} 条</span>
      </div>

      {error && <p className="mb-3 text-sm text-oxblood">{error}</p>}
      {notice && <p className="mb-3 text-sm text-jade">{notice}</p>}
      {loading && <LoadingState />}
      {!loading && items.length === 0 && (
        <EmptyState title="没有待处理的建议" text="玩家提的建议会出现在这里。" />
      )}

      <div className="flex flex-col gap-3">
        {items.map((item) => (
          <div key={item.feedbackId} className="panel-ink p-4">
            <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
              <span className="border border-rim px-2 py-0.5 text-ochre">
                {TYPE_LABELS[item.type] ?? item.type}
              </span>
              <span>{STATUS_LABELS[item.status] ?? item.status}</span>
              <span>·</span>
              <span>{item.actorDisplayNameSnapshot ?? item.actorUserId}</span>
              <span>·</span>
              <span><TimeDisplay iso={item.createdAt} /></span>
              <span>·</span>
              <span className="truncate">{item.guideId}（第 {item.guideVersion} 版）</span>
            </div>

            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              {item.message || '（提建议的人没有写说明）'}
            </p>
            {item.anchor && (
              <p className="mt-1 text-xs text-text-muted">定位到：{item.anchor}</p>
            )}
            {item.suggestedBody && (
              <details className="mt-2 border border-rim/60">
                <summary className="cursor-pointer px-3 py-2 text-xs text-ochre">
                  附修改稿（{item.suggestedBody.length} 字符，基于第 {item.suggestedFromVersion ?? item.guideVersion} 版）
                </summary>
                <div className="max-h-[28rem] overflow-y-auto border-t border-rim/60 px-3 py-2">
                  <div className="text-xs leading-relaxed text-text-secondary">
                    <Prose text={item.suggestedBody} />
                  </div>
                </div>
              </details>
            )}
            {item.resolutionNote && (
              <p className="mt-1 text-xs text-jade">处理说明：{item.resolutionNote}</p>
            )}

            {item.status === 'OPEN' && (
              <div className="mt-3">
                {activeId === item.feedbackId ? (
                  <div className="flex flex-col gap-2">
                    <input
                      className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                      placeholder="处理原因（必填，进审计）"
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                    />
                    <input
                      className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                      placeholder="给提建议的人看的说明（可选，会进回执）"
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                    />
                    <div className="flex flex-wrap gap-2">
                      {item.suggestedBody && (
                        <button
                          className="border border-jade bg-jade/10 px-3 py-1.5 text-sm text-jade hover:bg-jade/20 disabled:opacity-50"
                          disabled={busy}
                          onClick={() => void process(item, 'apply')}
                        >
                          采纳并应用到正文
                        </button>
                      )}
                      <button
                        className="border border-ochre bg-ochre/10 px-3 py-1.5 text-sm text-ochre hover:bg-ochre/20 disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void process(item, 'resolve')}
                      >
                        采纳并回执
                      </button>
                      <button
                        className="border border-rim px-3 py-1.5 text-sm text-text-secondary hover:border-ochre disabled:opacity-50"
                        disabled={busy}
                        onClick={() => void process(item, 'ignore')}
                      >
                        忽略并回执
                      </button>
                      <button
                        className="px-3 py-1.5 text-sm text-text-muted hover:text-ochre"
                        onClick={() => {
                          setActiveId(null)
                          setReason('')
                          setNote('')
                        }}
                      >
                        取消
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    className="border border-rim px-3 py-1.5 text-sm text-ochre hover:border-ochre"
                    onClick={() => {
                      setActiveId(item.feedbackId)
                      setReason('')
                      setNote('')
                      setError(null)
                      setNotice(null)
                    }}
                  >
                    处理这条
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </PageLayout>
  )
}
