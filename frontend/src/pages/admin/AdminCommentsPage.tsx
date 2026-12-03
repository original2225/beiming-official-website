/**
 * 社区评论审核台。
 *
 * 评论的常态是「不审」：提交时机器先过一遍，正常内容直接公开，明确违规的直接拒绝、
 * 根本不会入库。只有被判「可疑」的（联系方式、外链、广告招揽、辱骂、刷屏）才进这里，
 * 由人看一眼。
 *
 * 数据来自 `GET /community/admin/comments`：只认 `status` 过滤，`pageSize` 上限 100。
 * 动作：approve / reject 都要求 `reason`（审计）与 `idempotencyKey`；状态只允许
 * PENDING_REVIEW / NEEDS_CHANGES，否则后端回 409/49012 —— 这句必须翻成「已经被别人处理了」，
 * 而不是「操作失败」。offline 是已公开评论的下架手段。
 *
 * 权限：HELPER / ADMIN / OWNER 都能看与审核。
 */

import { useCallback, useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { approveComment, getAdminComments, offlineComment, rejectComment } from '../../api/modules/admin'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'

const PAGE_SIZE = 20

const STATUS_FILTERS = [
  { value: 'PENDING_REVIEW', label: '待确认' },
  { value: '', label: '全部' },
] as const

const STATUS_LABELS: Record<string, string> = {
  PENDING_REVIEW: '待确认',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  OFFLINE: '已下线',
  NEEDS_CHANGES: '需修改',
  ARCHIVED: '已归档',
}

interface CommentRow {
  commentId: string
  postId?: string
  body: string
  status?: string
  createdAt?: string
  authorName?: string
  authorId?: string
}

function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key]
  return typeof value === 'string' ? value : ''
}

function toRow(value: unknown): CommentRow | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const commentId = readString(raw, 'commentId')
  if (!commentId) return null
  const author = raw.author && typeof raw.author === 'object' ? (raw.author as Record<string, unknown>) : {}
  return {
    commentId,
    postId: readString(raw, 'postId') || undefined,
    body: readString(raw, 'body'),
    status: readString(raw, 'status') || undefined,
    createdAt: readString(raw, 'createdAt') || undefined,
    authorName: readString(raw, 'authorName') || readString(author, 'displayName') || readString(author, 'userId'),
    authorId: readString(author, 'userId') || undefined,
  }
}

export function AdminCommentsPage() {
  const [status, setStatus] = useState<string>('PENDING_REVIEW')
  const [rows, setRows] = useState<CommentRow[]>([])
  const [total, setTotal] = useState(0)
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [notice, setNotice] = useState('')
  const [busyId, setBusyId] = useState('')
  const [reason, setReason] = useState('')
  const [activeId, setActiveId] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    setLoadError('')
    try {
      const params: Record<string, string | number> = { page, pageSize: PAGE_SIZE }
      if (status) params.status = status
      const result = (await getAdminComments(params)) as { items?: unknown[]; total?: number }
      const nextRows = (result?.items ?? []).map(toRow).filter((row): row is CommentRow => row !== null)
      setRows(nextRows)
      setTotal(typeof result?.total === 'number' ? result.total : nextRows.length)
    } catch (e) {
      // 列表加载失败单独记：不能和「审核动作失败」共用一个 error，
      // 否则一次处理失败会把整页换成错误页。
      setLoadError(e instanceof ApiError ? describeApiError(e.code, e.message) : '待确认评论加载失败，请稍后重试。')
      setRows([])
      setTotal(0)
    } finally {
      setLoading(false)
    }
  }, [page, status])

  useEffect(() => {
    void load()
  }, [load])

  const act = async (commentId: string, action: 'approve' | 'reject' | 'offline') => {
    const trimmed = reason.trim()
    if (trimmed.length === 0) {
      setError('请先填写处理说明，它会进审计。')
      return
    }
    setBusyId(commentId)
    setError('')
    setNotice('')
    try {
      const body = {
        reason: trimmed,
        reviewComment: trimmed,
        idempotencyKey: `${action}-${commentId}-${Date.now()}`,
      }
      if (action === 'approve') await approveComment(commentId, body)
      else if (action === 'reject') await rejectComment(commentId, body)
      else await offlineComment(commentId, { reason: trimmed, publicReason: trimmed, idempotencyKey: body.idempotencyKey })
      setNotice(action === 'approve' ? '已通过，评论对所有人可见。' : action === 'reject' ? '已驳回。' : '已下线。')
      setActiveId('')
      setReason('')
      await load()
    } catch (e) {
      // 409/49012 = 这条已经被别人处理过，换个说法，别让管理员以为是自己点错了。
      if (e instanceof ApiError && (e.code === 49012 || e.code === 49014)) {
        setError('这条评论已经被别人处理过了，列表已刷新。')
        await load()
      } else {
        setError(e instanceof ApiError ? describeApiError(e.code, e.message) : '操作失败，请稍后重试。')
      }
    } finally {
      setBusyId('')
    }
  }

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="评" />
          <h1 className="font-display text-2xl text-indigo">评论审核</h1>
        </div>
        <InkStroke />
        <p className="mt-3 text-sm text-text-secondary">
          正常评论由系统直接放行，只有被判定为可疑的才进入这里。队列里通常很少。
        </p>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {STATUS_FILTERS.map((item) => (
          <button
            key={item.value || 'ALL'}
            type="button"
            onClick={() => {
              setStatus(item.value)
              setPage(1)
            }}
            className={status === item.value ? 'btn-ink text-xs' : 'btn-ink-ghost text-xs'}
          >
            {item.label}
          </button>
        ))}
        <span className="ml-2 text-xs text-text-muted">共 {total} 条</span>
      </div>

      {notice && <div className="mb-3 text-sm text-jade">{notice}</div>}
      {error && <div className="mb-3 text-sm text-cinnabar">{error}</div>}

      {loading ? (
        <LoadingState text="正在加载评论" />
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={status === 'PENDING_REVIEW' ? '没有待确认的评论' : '没有评论'}
          text={status === 'PENDING_REVIEW' ? '机器初筛判为可疑的评论会出现在这里。' : '换个筛选条件看看。'}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {rows.map((row) => (
            <article key={row.commentId} className="panel-glass p-4 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-text-muted">
                <div className="flex items-center gap-2">
                  <span className="text-text-secondary">{row.authorName || row.authorId || '未知用户'}</span>
                  {row.status && (
                    <span className="text-[0.65rem] border border-rim px-1.5 py-0.5">
                      {STATUS_LABELS[row.status] ?? row.status}
                    </span>
                  )}
                  {row.createdAt ? <TimeDisplay iso={row.createdAt} /> : null}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="text-ochre hover:text-indigo transition-colors"
                    onClick={() => {
                      setActiveId(activeId === row.commentId ? '' : row.commentId)
                      setReason('')
                    }}
                  >
                    {activeId === row.commentId ? '收起' : '处理'}
                  </button>
                </div>
              </div>

              <p className="text-sm text-text-primary whitespace-pre-wrap break-words">{row.body}</p>

              {activeId === row.commentId && (
                <div className="flex flex-col gap-2 border-t border-rim pt-3">
                  <label className="text-xs text-text-muted" htmlFor={`reason-${row.commentId}`}>
                    处理说明（进审计，用户不可见）
                  </label>
                  <input
                    id={`reason-${row.commentId}`}
                    className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-2 text-sm outline-none focus:border-indigo"
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="例如：含外部联系方式，按社区规范驳回"
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-ink text-xs"
                      disabled={busyId === row.commentId}
                      onClick={() => void act(row.commentId, 'approve')}
                    >
                      通过
                    </button>
                    <button
                      type="button"
                      className="btn-ink-ghost text-xs"
                      disabled={busyId === row.commentId}
                      onClick={() => void act(row.commentId, 'reject')}
                    >
                      驳回
                    </button>
                    {row.status === 'APPROVED' && (
                      <button
                        type="button"
                        className="btn-ink-ghost text-xs"
                        disabled={busyId === row.commentId}
                        onClick={() => void act(row.commentId, 'offline')}
                      >
                        下线
                      </button>
                    )}
                  </div>
                </div>
              )}
            </article>
          ))}

          {total > PAGE_SIZE && (
            <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
          )}
        </div>
      )}
    </PageLayout>
  )
}
