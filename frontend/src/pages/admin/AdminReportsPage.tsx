/**
 * 社区举报处理台。
 *
 * 数据来自社区模块的后台举报接口，页面不塞任何示例举报：
 * - 队列：`GET /community/admin/reports`。后端只认 `status` 过滤，**没有 `reasonType` 参数**，
 *   而 `pageSize` 上限是 100（超了 400/40002）。所以这里按 100 条一页取完（最多 5 页），
 *   原因筛选与翻页都在前端做；取不满时如实标注「只载入了最近 N 条」。
 * - 详情：`GET /community/admin/reports/{reportId}`，与列表同构，但重进一次能拿到别人的最新处理。
 * - 被举报对象：举报视图只有 `targetType` / `targetId`，**没有标题与作者**，
 *   帖子要再调 `GET /community/admin/posts/{postId}`；列表里只为当前可见页补这一跳，带缓存。
 * - 动作：assign / dismiss / resolve。三条都要求 `reason`（审计），
 *   dismiss / resolve 还要求 `resolution`（1~1000 字，缺了 400/40001）。
 *   状态只允许 OPEN / UNDER_REVIEW，否则后端回 409/49014 —— 这句必须翻成「已经被别人处理了」。
 *
 * 权限：HELPER 能看、能认领自己那份、能忽略与警告；「隐藏帖子/评论」的下线接口只放
 * ADMIN / OWNER，所以界面不给 HELPER 这个选项，免得点了必然 403。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import {
  assignCommunityReport,
  dismissCommunityReport,
  getAdminPost,
  getAdminReport,
  getAdminReports,
  offlineComment,
  offlinePost,
  resolveCommunityReport,
} from '../../api/modules/admin'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'
import { ROUTES } from '../../constants/routes'
import type { CommunityAdminPostView, CommunityReportView } from '../../types/view-models'

/** 每条 100 条是后端 pageSize 上限；超过 5 页就不再往下拉，宁可少载也不拖死页面。 */
const FETCH_PAGE_SIZE = 100
const MAX_FETCH_PAGES = 5

const PAGE_SIZE = 12

/** 只有这两个状态能被指派 / 忽略 / 处理完成，其余一律只读。 */
const ACTIVE_STATUSES = new Set(['OPEN', 'UNDER_REVIEW'])

const STATUS_LABELS: Record<string, string> = {
  OPEN: '待处理',
  UNDER_REVIEW: '已指派',
  RESOLVED: '已处理',
  DISMISSED: '已忽略',
  ESCALATED: '已升级',
  ARCHIVED: '已归档',
}

const STATUS_CLASS: Record<string, string> = {
  OPEN: 'border-cinnabar/40 bg-cinnabar/10 text-cinnabar',
  UNDER_REVIEW: 'border-ochre/40 bg-ochre/10 text-ochre',
  RESOLVED: 'border-jade/40 bg-jade/10 text-jade',
  DISMISSED: 'border-rim bg-ink-700 text-text-muted',
  ESCALATED: 'border-cinnabar/40 bg-cinnabar/10 text-cinnabar',
  ARCHIVED: 'border-rim bg-ink-700 text-text-muted',
}

const REASON_LABELS: Record<string, string> = {
  SPAM: '垃圾信息',
  HARASSMENT: '骚扰攻击',
  INAPPROPRIATE: '不当内容',
  COPYRIGHT: '版权侵权',
  IMPERSONATION: '冒名顶替',
  GAME_VIOLATION: '违反服务器规则',
  OTHER: '其他',
}

const REASON_ORDER = ['SPAM', 'HARASSMENT', 'INAPPROPRIATE', 'COPYRIGHT', 'IMPERSONATION', 'GAME_VIOLATION', 'OTHER']

const FILTER_STATUSES = ['OPEN', 'UNDER_REVIEW', 'RESOLVED', 'DISMISSED']

type Disposition = 'HIDE' | 'WARN'
type PendingAction = 'none' | 'dismiss' | 'resolve'

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status
}

function reasonLabel(reasonType: string): string {
  return REASON_LABELS[reasonType] ?? reasonType
}

function reporterName(report: CommunityReportView): string {
  const name = report.reporter?.displayNameSnapshot
  if (name) return name
  const userId = report.reporter?.userId
  return userId ? `用户 ${userId.slice(0, 8)}` : '未记录'
}

function assigneeLabel(assigneeUserId: string, currentUserId?: string): string {
  if (currentUserId && assigneeUserId === currentUserId) return '你'
  return `用户 ${assigneeUserId.slice(0, 8)}`
}

/** 处理说明可能很长，摘要截断但保留换行语义。 */
function excerpt(text?: string | null, max = 420): string {
  const value = (text ?? '').trim()
  if (!value) return ''
  return value.length > max ? `${value.slice(0, max)}…` : value
}

/** 8~80 位的幂等键：双击提交时后端按它去重，别用短串。 */
function newIdempotencyKey(): string {
  return `report-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function isStateConflict(error: unknown): boolean {
  return error instanceof ApiError && error.code === 49014
}

function actionErrorText(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 49014) return '这条举报已经被别人处理了'
    return describeApiError(error.code, error.message)
  }
  return '操作失败，请稍后重试。'
}

function ReportStatusBadge({ status }: { status: string }) {
  return (
    <span className={`shrink-0 rounded-sm border px-2 py-0.5 text-caption ${STATUS_CLASS[status] ?? 'border-rim text-text-muted'}`}>
      {statusLabel(status)}
    </span>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <span className="w-20 shrink-0 text-xs text-text-muted">{label}</span>
      <span className="min-w-0 flex-1 text-text-primary">{children}</span>
    </div>
  )
}

export function AdminReportsPage() {
  const user = useCurrentUser()
  const role = user?.role
  const isStaff = role === 'HELPER' || role === 'ADMIN' || role === 'OWNER'
  // 下线帖子 / 评论的接口只认 ADMIN、OWNER；HELPER 只能警告。
  const canHideTarget = role === 'ADMIN' || role === 'OWNER'

  const [reports, setReports] = useState<CommunityReportView[]>([])
  const [truncated, setTruncated] = useState(false)
  const [loading, setLoading] = useState(true)
  const [queueError, setQueueError] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [reasonFilter, setReasonFilter] = useState('ALL')
  const [page, setPage] = useState(1)

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<CommunityReportView | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [posts, setPosts] = useState<Record<string, CommunityAdminPostView | null>>({})

  const [pending, setPending] = useState<PendingAction>('none')
  const [dismissReason, setDismissReason] = useState('')
  const [resolveNote, setResolveNote] = useState('')
  // 隐藏帖子 / 评论时后端要求 publicReason（1~200 字，作者能看到），不能拿内部处理说明顶替。
  const [hidePublicReason, setHidePublicReason] = useState('')
  const [disposition, setDisposition] = useState<Disposition>('WARN')
  const [actionError, setActionError] = useState('')
  const [acting, setActing] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)

  /**
   * quiet = 动作成功后的静默刷新：不切整页 loading、失败也不把详情区顶成错误页
   * （这一条举报的最新状态已经由动作响应写进 detail，列表只是顺带对齐）。
   */
  const loadQueue = useCallback(async (quiet = false) => {
    if (!isStaff) {
      setLoading(false)
      setQueueError('')
      setReports([])
      return
    }
    if (!quiet) setLoading(true)
    setQueueError('')
    try {
      const collected: CommunityReportView[] = []
      let total = 0
      for (let index = 0; index < MAX_FETCH_PAGES; index += 1) {
        const result = await getAdminReports({ page: index + 1, pageSize: FETCH_PAGE_SIZE })
        const items = result?.items ?? []
        collected.push(...items)
        total = result?.total ?? collected.length
        if (items.length === 0 || collected.length >= total) break
      }
      setReports(collected)
      setTruncated(collected.length < total)
    } catch (e) {
      if (quiet) return
      setQueueError(e instanceof ApiError ? describeApiError(e.code, e.message) : '举报队列加载失败，请稍后重试。')
      setReports([])
    } finally {
      if (!quiet) setLoading(false)
    }
  }, [isStaff])

  useEffect(() => { void loadQueue() }, [loadQueue])

  // 列表里的标题需要逐个补帖子；只为当前可见页发请求，已取到的记住，翻回去不再打接口。
  const filtered = useMemo(
    () =>
      reports.filter(
        (report) =>
          (statusFilter === 'ALL' || report.status === statusFilter) &&
          (reasonFilter === 'ALL' || report.reasonType === reasonFilter),
      ),
    [reports, statusFilter, reasonFilter],
  )

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
  // 处理完一条后列表变短，页码可能越界；渲染时夹一页，不回写 state（避免 effect 里的级联渲染）。
  const currentPage = Math.min(page, totalPages)
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)

  const missingPostIds = visible
    .filter((report) => report.targetType === 'POST' && !(report.targetId in posts))
    .map((report) => report.targetId)
  const missingPostKey = Array.from(new Set(missingPostIds)).join('|')

  useEffect(() => {
    if (!missingPostKey) return
    let cancelled = false
    const ids = missingPostKey.split('|')
    void Promise.all(
      ids.map(async (postId) => {
        try {
          const post = await getAdminPost(postId)
          return [postId, post] as const
        } catch {
          return [postId, null] as const
        }
      }),
    ).then((entries) => {
      if (cancelled) return
      setPosts((current) => {
        const next = { ...current }
        for (const [postId, post] of entries) next[postId] = post
        return next
      })
    })
    return () => { cancelled = true }
  }, [missingPostKey])

  // 点开一条举报：详情接口重取一次，别人的处理结果不会停在旧列表上。
  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    setDetailLoading(true)
    setDetailError('')
    getAdminReport(selectedId)
      .then((report) => {
        if (cancelled) return
        setDetail(report)
        if (report.targetType === 'POST') {
          void getAdminPost(report.targetId)
            .then((post) => {
              if (!cancelled) setPosts((current) => ({ ...current, [report.targetId]: post }))
            })
            .catch(() => {
              if (!cancelled) setPosts((current) => ({ ...current, [report.targetId]: null }))
            })
        }
      })
      .catch((e: unknown) => {
        if (cancelled) return
        setDetailError(e instanceof ApiError ? describeApiError(e.code, e.message) : '举报详情加载失败。')
      })
      .finally(() => {
        if (!cancelled) setDetailLoading(false)
      })
    return () => { cancelled = true }
  }, [selectedId])

  const openReport = (report: CommunityReportView) => {
    setSelectedId(report.reportId)
    setDetail(report)
    setDetailError('')
    setPending('none')
    setDismissReason('')
    setResolveNote('')
    setHidePublicReason('')
    setDisposition('WARN')
    setActionError('')
  }

  const refreshAfterConflict = async () => {
    await loadQueue(true)
    if (!selectedId) return
    try {
      const fresh = await getAdminReport(selectedId)
      setDetail(fresh)
      setDetailError('')
    } catch {
      setDetail(null)
      setDetailError('这条举报已经不在队列里了，可能已被归档或删除。')
    }
  }

  const handleAssign = async () => {
    if (!detail || !user) return
    setActing(true)
    setActionError('')
    try {
      const updated = await assignCommunityReport(detail.reportId, {
        assigneeUserId: user.userId,
        reason: '举报处理台认领举报',
        idempotencyKey: newIdempotencyKey(),
      })
      setDetail(updated)
      setPending('none')
      setFeedback({ tone: 'ok', text: '已将这条举报指派给你，状态更新为「已指派」。' })
      await loadQueue(true)
    } catch (e) {
      setActionError(actionErrorText(e))
      if (isStateConflict(e)) await refreshAfterConflict()
    } finally {
      setActing(false)
    }
  }

  const handleDismiss = async () => {
    if (!detail) return
    const reason = dismissReason.trim()
    if (!reason) {
      setActionError('忽略举报必须填写理由。')
      return
    }
    setActing(true)
    setActionError('')
    try {
      const updated = await dismissCommunityReport(detail.reportId, {
        resolution: reason,
        reason: '举报处理台忽略举报',
        idempotencyKey: newIdempotencyKey(),
      })
      setDetail(updated)
      setPending('none')
      setDismissReason('')
      setFeedback({ tone: 'ok', text: '已忽略这条举报，理由已记录。' })
      await loadQueue(true)
    } catch (e) {
      setActionError(actionErrorText(e))
      if (isStateConflict(e)) await refreshAfterConflict()
    } finally {
      setActing(false)
    }
  }

  const handleResolve = async () => {
    if (!detail) return
    const note = resolveNote.trim()
    if (!note) {
      setActionError('处理完成必须填写处理说明。')
      return
    }
    if (disposition === 'HIDE' && !canHideTarget) {
      setActionError('只有管理员或服主可以隐藏内容。')
      return
    }
    const publicReason = hidePublicReason.trim()
    if (disposition === 'HIDE' && !publicReason) {
      setActionError('隐藏内容时必须填写对作者可见的理由。')
      return
    }
    const targetLabel = detail.targetType === 'COMMENT' ? '评论' : '帖子'
    const resolution = `处置：${disposition === 'HIDE' ? `隐藏${targetLabel}` : '仅警告'}。${note}`

    setActing(true)
    setActionError('')
    let hidden = false
    try {
      if (disposition === 'HIDE') {
        // 先下线内容再结案：下线失败时不能把举报标成「已处理」，否则队列里看不到、帖子还在。
        const body = {
          reason: `举报 ${detail.reportId} 处理：隐藏${targetLabel}`,
          publicReason,
          idempotencyKey: newIdempotencyKey(),
        }
        if (detail.targetType === 'COMMENT') {
          await offlineComment(detail.targetId, body)
        } else {
          await offlinePost(detail.targetId, body)
        }
        hidden = true
      }
      const updated = await resolveCommunityReport(detail.reportId, {
        resolution,
        reason: '举报处理台处理完成',
        idempotencyKey: newIdempotencyKey(),
      })
      setDetail(updated)
      setPending('none')
      setResolveNote('')
      setHidePublicReason('')
      setFeedback({
        tone: 'ok',
        text: disposition === 'HIDE' ? `已隐藏${targetLabel}并完成处理。` : '已记录警告并完成处理。',
      })
      await loadQueue(true)
    } catch (e) {
      if (isStateConflict(e)) {
        setActionError(hidden ? `被举报${targetLabel}已隐藏；这条举报已经被别人处理了，请查看最新状态。` : '这条举报已经被别人处理了')
        await refreshAfterConflict()
      } else {
        setActionError(actionErrorText(e))
      }
    } finally {
      setActing(false)
    }
  }

  const canAct = Boolean(detail && isStaff && ACTIVE_STATUSES.has(detail.status))
  const canAssignSelf = Boolean(canAct && detail && detail.assigneeUserId !== user?.userId)
  const canHideOption = canHideTarget && (detail?.targetType === 'POST' || detail?.targetType === 'COMMENT')

  const targetPost = detail && detail.targetType === 'POST' ? posts[detail.targetId] : undefined

  const timeline = useMemo(() => {
    if (!detail) return []
    const entries: Array<{ key: string; at?: string; title: string; note: string }> = [
      {
        key: 'created',
        at: detail.createdAt,
        title: '举报提交',
        note: `举报人 ${reporterName(detail)}`,
      },
    ]
    if (detail.assigneeUserId) {
      entries.push({
        key: 'assign',
        at: detail.status === 'UNDER_REVIEW' ? detail.updatedAt : undefined,
        title: '指派处理',
        note: `受派人 ${assigneeLabel(detail.assigneeUserId, user?.userId)}`,
      })
    }
    if (detail.resolvedAt || detail.status === 'RESOLVED' || detail.status === 'DISMISSED') {
      entries.push({
        key: 'result',
        at: detail.resolvedAt ?? detail.updatedAt,
        title: detail.status === 'DISMISSED' ? '已忽略' : '处理完成',
        note: detail.resolution || '未填写处理说明',
      })
    }
    return entries
  }, [detail, user?.userId])

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="举" />
          <h1 className="font-display text-2xl text-indigo">举报处理</h1>
        </div>
        <InkStroke />
        <p className="mt-3 text-xs text-text-secondary">
          社区帖子与评论的举报按提交时间倒序排列。打开一条举报可以认领、忽略或处理完成；被举报内容是否下线由处置方式决定。
        </p>
      </div>

      {feedback && (
        <div
          role="status"
          className={`panel-ink mb-4 px-4 py-3 text-sm ${feedback.tone === 'warn' ? 'text-cinnabar' : 'text-jade'}`}
        >
          {feedback.text}
        </div>
      )}

      {!canHideTarget && isStaff && (
        <p className="panel-ink mb-4 px-4 py-3 text-xs text-text-secondary">
          你当前的身份是协助者，可以认领、忽略与警告；隐藏帖子或评论由管理员、服主执行。
        </p>
      )}

      {loading && <LoadingState />}

      {!loading && queueError && (
        <div className="panel-ink p-4">
          <p className="text-sm text-cinnabar">{queueError}</p>
          <button
            type="button"
            onClick={() => void loadQueue()}
            className="mt-3 rounded-full border border-rim px-4 py-1.5 text-xs text-ochre transition-colors hover:border-ochre"
          >
            重试
          </button>
        </div>
      )}

      {!loading && !queueError && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_460px]">
          <section className="min-w-0">
            <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
              <label className="text-text-muted" htmlFor="report-status">状态</label>
              <select
                id="report-status"
                value={statusFilter}
                onChange={(event) => { setStatusFilter(event.target.value); setPage(1) }}
                className="rounded-md border border-rim bg-surface px-2 py-1 text-sm text-text-primary"
              >
                <option value="ALL">全部（{reports.length}）</option>
                {FILTER_STATUSES.map((status) => (
                  <option key={status} value={status}>{statusLabel(status)}</option>
                ))}
              </select>

              <label className="text-text-muted" htmlFor="report-reason">原因</label>
              <select
                id="report-reason"
                value={reasonFilter}
                onChange={(event) => { setReasonFilter(event.target.value); setPage(1) }}
                className="rounded-md border border-rim bg-surface px-2 py-1 text-sm text-text-primary"
              >
                <option value="ALL">全部原因</option>
                {REASON_ORDER.map((reasonType) => (
                  <option key={reasonType} value={reasonType}>{reasonLabel(reasonType)}</option>
                ))}
              </select>

              <span className="text-xs text-text-muted">当前显示 {filtered.length} 条</span>
            </div>

            {truncated && (
              <p className="mb-2 text-caption text-ochre">
                只载入了最近 {reports.length} 条举报，更早的记录未取回。
              </p>
            )}

            {filtered.length === 0 && (
              <EmptyState
                text={
                  reports.length === 0
                    ? '没有待处理的举报'
                    : '当前筛选条件下没有举报，换一个状态或原因再看看。'
                }
              />
            )}

            {visible.map((report) => {
              const active = report.reportId === selectedId
              const post = report.targetType === 'POST' ? posts[report.targetId] : undefined
              const title = report.targetType === 'POST'
                ? post?.title || `帖子 ${report.targetId}`
                : `评论 ${report.targetId}`
              return (
                <button
                  key={report.reportId}
                  type="button"
                  onClick={() => openReport(report)}
                  aria-pressed={active}
                  className={`panel-ink mb-2 flex w-full items-start justify-between gap-3 p-3 text-left transition-colors hover:border-indigo ${active ? 'border-indigo' : ''}`}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm text-text-primary">{title}</p>
                    <p className="mt-1 truncate text-xs text-text-secondary">
                      {reasonLabel(report.reasonType)}
                      {report.targetType === 'POST' && post?.author?.displayNameSnapshot
                        ? ` · 作者 ${post.author.displayNameSnapshot}`
                        : ''}
                    </p>
                    <p className="mt-1 text-caption text-text-muted">
                      举报人 {reporterName(report)}
                      {report.createdAt ? <> · <TimeDisplay iso={report.createdAt} /></> : null}
                    </p>
                  </div>
                  <ReportStatusBadge status={report.status} />
                </button>
              )
            })}

            {filtered.length > PAGE_SIZE && (
              <Pagination page={currentPage} pageSize={PAGE_SIZE} total={filtered.length} onChange={setPage} />
            )}
          </section>

          <section className="min-w-0">
            {!detail && (
              <div className="panel-ink flex min-h-64 items-center justify-center p-6 text-center text-sm text-text-muted">
                从左侧选择一条举报查看详情。
              </div>
            )}

            {detail && (
              <div className="panel-ink p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-lg text-text-primary">
                      {detail.targetType === 'POST'
                        ? targetPost?.title || `帖子 ${detail.targetId}`
                        : `评论 ${detail.targetId}`}
                    </h2>
                    <p className="mt-1 text-xs text-text-muted">举报 #{detail.reportId}</p>
                  </div>
                  <ReportStatusBadge status={detail.status} />
                </div>

                {detailLoading && <p className="mt-2 text-xs text-text-muted">正在读取完整详情…</p>}
                {detailError && <p className="mt-2 text-xs text-cinnabar">{detailError}</p>}

                <div className="mt-3 divide-y divide-rim">
                  <Field label="举报原因">{reasonLabel(detail.reasonType)}</Field>
                  <Field label="举报人">{reporterName(detail)}</Field>
                  <Field label="提交时间">{detail.createdAt ? <TimeDisplay iso={detail.createdAt} /> : '未记录'}</Field>
                  <Field label="受派人">
                    {detail.assigneeUserId
                      ? assigneeLabel(detail.assigneeUserId, user?.userId)
                      : '尚未指派'}
                  </Field>
                  <Field label="处置结果">{detail.resolution || '尚未处理'}</Field>
                </div>

                <div className="mt-4">
                  <h3 className="font-display text-xs text-ochre">被举报对象</h3>
                  {detail.targetType === 'POST' ? (
                    <>
                      {targetPost ? (
                        <>
                          <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">
                            {excerpt(targetPost.summary || targetPost.body) || '这条帖子没有填写正文摘要。'}
                          </p>
                          <p className="mt-1 text-xs text-text-muted">
                            作者 {targetPost.author?.displayNameSnapshot || '未记录'}
                            {' · '}
                            状态 {targetPost.status || '未记录'}
                          </p>
                        </>
                      ) : targetPost === null ? (
                        <p className="mt-2 text-sm text-text-muted">帖子内容读取失败，可能已被删除。</p>
                      ) : (
                        <p className="mt-2 text-sm text-text-muted">正在读取帖子内容…</p>
                      )}
                      <a
                        href={ROUTES.POST.replace(':postId', encodeURIComponent(detail.targetId))}
                        target="_blank"
                        rel="noreferrer"
                        className="mt-2 inline-flex items-center gap-1 text-xs text-jade hover:text-text-primary"
                      >
                        在新标签打开原帖
                        <ExternalLink size={12} />
                      </a>
                    </>
                  ) : detail.targetType === 'COMMENT' ? (
                    <p className="mt-2 text-sm text-text-muted">
                      被举报对象是一条评论（{detail.targetId}）。举报接口只返回评论 ID，没有单条评论正文可读。
                    </p>
                  ) : (
                    <p className="mt-2 text-sm text-text-muted">未知对象类型 {detail.targetType}。</p>
                  )}
                </div>

                <div className="mt-4">
                  <h3 className="font-display text-xs text-ochre">举报说明</h3>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">
                    {detail.description || '举报人没有填写补充说明。'}
                  </p>
                  {detail.evidenceLinks?.length ? (
                    <ul className="mt-2 space-y-1">
                      {detail.evidenceLinks.map((link) => (
                        <li key={link}>
                          <a
                            href={link}
                            target="_blank"
                            rel="noreferrer"
                            className="break-all text-xs text-jade hover:text-text-primary"
                          >
                            {link}
                          </a>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>

                <div className="mt-4">
                  <h3 className="font-display text-xs text-ochre">处理历史</h3>
                  <ol className="mt-2 space-y-2">
                    {timeline.map((entry) => (
                      <li key={entry.key} className="flex gap-3 text-sm">
                        <span className="w-20 shrink-0 text-xs text-text-muted">
                          {entry.at ? <TimeDisplay iso={entry.at} /> : '时间未记录'}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="text-text-primary">{entry.title}</span>
                          <span className="mt-0.5 block whitespace-pre-wrap text-xs text-text-secondary">{entry.note}</span>
                        </span>
                      </li>
                    ))}
                  </ol>
                  <p className="mt-2 text-caption text-text-muted">
                    后端只保留最新受派人、最终结果与对应时间，没有逐步操作日志；这里按现有字段还原，缺失的时间点不做推测。
                  </p>
                </div>

                {canAct && (
                  <div className="mt-5 border-t border-rim pt-4">
                    <h3 className="font-display text-xs text-ochre">处理操作</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {canAssignSelf && (
                        <button
                          type="button"
                          onClick={() => void handleAssign()}
                          disabled={acting}
                          className="rounded-full bg-ochre/12 px-4 py-1.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/20 disabled:opacity-50"
                        >
                          指派给自己
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => { setPending(pending === 'dismiss' ? 'none' : 'dismiss'); setActionError('') }}
                        aria-pressed={pending === 'dismiss'}
                        className={`rounded-full px-4 py-1.5 text-xs transition-colors ${
                          pending === 'dismiss' ? 'bg-cinnabar/15 text-cinnabar' : 'bg-ink-700 text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        忽略
                      </button>
                      <button
                        type="button"
                        onClick={() => { setPending(pending === 'resolve' ? 'none' : 'resolve'); setActionError('') }}
                        aria-pressed={pending === 'resolve'}
                        className={`rounded-full px-4 py-1.5 text-xs transition-colors ${
                          pending === 'resolve' ? 'bg-jade/15 text-jade' : 'bg-ink-700 text-text-secondary hover:text-text-primary'
                        }`}
                      >
                        处理完成
                      </button>
                    </div>

                    {pending === 'dismiss' && (
                      <div className="mt-3">
                        <label htmlFor="dismiss-reason" className="text-xs text-text-muted">忽略理由</label>
                        <textarea
                          id="dismiss-reason"
                          value={dismissReason}
                          onChange={(event) => { setDismissReason(event.target.value); setActionError('') }}
                          rows={3}
                          maxLength={1000}
                          placeholder="写明为什么不需要处理这条举报，例如「举报内容未违规」。"
                          className="mt-1 w-full rounded-md border border-rim bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                        />
                        <button
                          type="button"
                          onClick={() => void handleDismiss()}
                          disabled={acting}
                          className="mt-2 rounded-full bg-cinnabar/15 px-4 py-1.5 text-xs font-medium text-cinnabar transition-colors hover:bg-cinnabar/20 disabled:opacity-50"
                        >
                          {acting ? '提交中…' : '确认忽略'}
                        </button>
                      </div>
                    )}

                    {pending === 'resolve' && (
                      <div className="mt-3">
                        <fieldset>
                          <legend className="text-xs text-text-muted">处置方式</legend>
                          <div className="mt-1 flex flex-wrap gap-2">
                            <label className={`rounded-full px-3 py-1 text-xs ${disposition === 'WARN' ? 'bg-ochre/15 text-ochre' : 'bg-ink-700 text-text-secondary'}`}>
                              <input
                                type="radio"
                                name="disposition"
                                value="WARN"
                                checked={disposition === 'WARN'}
                                onChange={() => setDisposition('WARN')}
                                className="mr-1 align-middle"
                              />
                              仅警告
                            </label>
                            <label className={`rounded-full px-3 py-1 text-xs ${disposition === 'HIDE' ? 'bg-cinnabar/15 text-cinnabar' : 'bg-ink-700 text-text-secondary'} ${canHideOption ? '' : 'opacity-50'}`}>
                              <input
                                type="radio"
                                name="disposition"
                                value="HIDE"
                                checked={disposition === 'HIDE'}
                                onChange={() => setDisposition('HIDE')}
                                disabled={!canHideOption}
                                className="mr-1 align-middle"
                              />
                              隐藏{detail.targetType === 'COMMENT' ? '评论' : '帖子'}
                            </label>
                          </div>
                        </fieldset>
                        {!canHideOption && (
                          <p className="mt-1 text-caption text-text-muted">
                            {canHideTarget
                              ? '该举报对象不是帖子或评论，无法执行隐藏，只能警告。'
                              : '隐藏内容需要管理员或服主权限，当前身份只能警告。'}
                          </p>
                        )}

                        {disposition === 'HIDE' && (
                          <div className="mt-3">
                            <label htmlFor="hide-public-reason" className="text-xs text-text-muted">
                              对作者可见的理由（隐藏时必填，最多 200 字）
                            </label>
                            <input
                              id="hide-public-reason"
                              type="text"
                              value={hidePublicReason}
                              onChange={(event) => { setHidePublicReason(event.target.value); setActionError('') }}
                              maxLength={200}
                              placeholder="作者会看到这句话，写清楚内容为什么被隐藏。"
                              className="mt-1 w-full rounded-md border border-rim bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                            />
                          </div>
                        )}

                        <label htmlFor="resolve-note" className="mt-3 block text-xs text-text-muted">处理说明</label>
                        <textarea
                          id="resolve-note"
                          value={resolveNote}
                          onChange={(event) => { setResolveNote(event.target.value); setActionError('') }}
                          rows={3}
                          maxLength={800}
                          placeholder="写明判定依据与处置结论，这段会记录在举报档案里。"
                          className="mt-1 w-full rounded-md border border-rim bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                        />
                        <button
                          type="button"
                          onClick={() => void handleResolve()}
                          disabled={acting}
                          className="mt-2 rounded-full bg-jade/15 px-4 py-1.5 text-xs font-medium text-jade transition-colors hover:bg-jade/20 disabled:opacity-50"
                        >
                          {acting ? '提交中…' : '确认处理完成'}
                        </button>
                      </div>
                    )}

                    {actionError && <p className="mt-2 text-xs text-cinnabar">{actionError}</p>}
                  </div>
                )}

                {!canAct && isStaff && (
                  <p className="mt-5 border-t border-rim pt-3 text-xs text-text-muted">
                    这条举报已是「{statusLabel(detail.status)}」，不能再指派或处理。
                  </p>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </PageLayout>
  )
}
