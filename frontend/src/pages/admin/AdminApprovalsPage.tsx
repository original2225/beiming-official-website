/**
 * 入服审核台。
 *
 * 数据全部来自白名单后台接口，不塞任何示例申请人：
 * - 队列：`GET /whitelist/admin/applications?status=…`，逐个状态取回后合并。
 *   后端只接受单状态过滤，没有「多状态一次查」的参数，所以这里并发取三次
 *   （待审核 / 审核中 / 已补材料），再在前端按提交时间从早到晚排队——
 *   等得最久的人排在最前面，这是审核台唯一有意义的排序。
 * - 详情：`GET /whitelist/admin/applications/{id}`，比列表多内部备注和补材料记录。
 * - 动作：通过 / 驳回 / 要求补材料，三条都要求请求体；驳回没有理由后端会回 400。
 *
 * 权限：HELPER 可以进这个路由、也能看详情，但后端 approve / reject /
 * request-supplement 只放行 ADMIN、OWNER。界面因此对 HELPER 只读，不给出点了必然 403 的按钮。
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import {
  approveWhitelistApplication,
  getAdminExamSession,
  getAdminWhitelistApplication,
  getAdminWhitelistApplications,
  rejectWhitelistApplication,
  requestWhitelistSupplement,
} from '../../api/modules/account'
import { describeApiError } from '../../api/errorMessages'
import { notify } from '../../notify/notifyStore'
import {
  APPROVE_COMMENT_DEFAULT,
  REJECT_REASON_TEMPLATES,
  SERVER_TYPE_LABELS,
  WHITELIST_STATUS_LABELS,
  WHITELIST_STATUS_TONE,
} from '../../constants/admission'
import { ApiError } from '../../types/api'
import type {
  ExamSessionDetailView,
  WhitelistApplicationView,
  WhitelistStatus,
} from '../../types/view-models'

/** 进入待审队列的三个状态。2026-12-03 起后端 status 支持逗号分隔多值，一次查询拿全；
 *  仍然没有「待审」这种聚合枚举值，所以这里必须把三个状态写全。 */
const QUEUE_STATUSES = ['PENDING_REVIEW', 'UNDER_REVIEW', 'SUPPLEMENT_SUBMITTED'] as const

/** 单次最多 100 条（后端 pageSize 上限），队列通常远小于这个量。 */
const QUEUE_PAGE_SIZE = 100
const PAGE_SIZE = 8

type ActionKind = 'approve' | 'reject' | 'supplement'

const ACTION_LABELS: Record<ActionKind, string> = {
  approve: '通过',
  reject: '驳回',
  supplement: '要求补材料',
}

const ACTION_CONFIRM_LABELS: Record<ActionKind, string> = {
  approve: '确认通过',
  reject: '确认驳回',
  supplement: '发送补材料通知',
}

/** 申请人展示名：没有昵称快照就退到用户短 ID，绝不编一个名字出来。 */
function applicantName(application: WhitelistApplicationView): string {
  if (application.displayNameSnapshot) return application.displayNameSnapshot
  if (application.userId) return `用户 ${application.userId.slice(0, 8)}`
  return `申请 #${application.applicationId.slice(0, 8)}`
}

/** 等待时长：按分钟向上取整，避免刚提交就显示「0 分钟」。 */
function waitingLabel(iso?: string | null): string {
  if (!iso) return '—'
  const elapsed = Date.now() - new Date(iso).getTime()
  if (!Number.isFinite(elapsed) || elapsed < 0) return '刚刚'
  const minutes = Math.max(1, Math.floor(elapsed / 60000))
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时 ${minutes % 60} 分钟`
  const days = Math.floor(hours / 24)
  return `${days} 天 ${hours % 24} 小时`
}

function statusBadge(status?: WhitelistStatus) {
  if (!status) return null
  return (
    <span className={`shrink-0 rounded-sm px-2 py-0.5 text-caption ${WHITELIST_STATUS_TONE[status]}`}>
      {WHITELIST_STATUS_LABELS[status]}
    </span>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 py-2 text-sm">
      <span className="w-24 shrink-0 text-xs text-text-muted">{label}</span>
      <span className="min-w-0 flex-1 text-text-primary">{children}</span>
    </div>
  )
}

export function AdminApprovalsPage() {
  const user = useCurrentUser()
  // 后端三条动作接口只认 ADMIN / OWNER；HELPER 能看，不能动。
  const canReview = user?.role === 'ADMIN' || user?.role === 'OWNER'

  const [queue, setQueue] = useState<WhitelistApplicationView[]>([])
  const [loading, setLoading] = useState(true)
  const [queueError, setQueueError] = useState('')
  const [queueTruncated, setQueueTruncated] = useState<{ more: boolean; total: number }>({ more: false, total: 0 })
  const [page, setPage] = useState(1)

  const [searchParams] = useSearchParams()
  // 从通知点进来会带 ?application=xxx：直接选中那份申请（花蝉 2026-12-05）
  const [selectedId, setSelectedId] = useState<string | null>(() => searchParams.get('application'))
  const [detail, setDetail] = useState<WhitelistApplicationView | null>(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const [detailError, setDetailError] = useState('')
  const [exam, setExam] = useState<ExamSessionDetailView | null>(null)
  const [examError, setExamError] = useState('')

  const [action, setAction] = useState<ActionKind>('approve')
  const [comments, setComments] = useState<Record<ActionKind, string>>({
    approve: APPROVE_COMMENT_DEFAULT,
    reject: '',
    supplement: '',
  })
  const [actionError, setActionError] = useState('')
  const [acting, setActing] = useState(false)
  const [feedback, setFeedback] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)

  // 批量操作：后端三条动作接口一次只处理一条申请，批量只能在前端串行循环。
  // 选中的是 applicationId 而不是整条记录，队列刷新后靠 id 剔除已不存在的项。
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set())
  const [bulkMode, setBulkMode] = useState<'approve' | 'reject' | null>(null)
  const [bulkComment, setBulkComment] = useState('')
  const [bulkError, setBulkError] = useState('')
  const [bulkRunning, setBulkRunning] = useState(false)
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 })

  const loadQueue = useCallback(async () => {
    setLoading(true)
    setQueueError('')
    try {
      // 2026-12-03：后端 status 改成支持逗号分隔的多值，一次就能拿全三个状态。
      // 原来是并发查三次、每状态一页（100 条）再在客户端合并 —— 队列一旦超过
      // 300 条就会有申请永远排不上队，而漏掉的是**待审申请**本身。
      const result = (await getAdminWhitelistApplications({
        status: QUEUE_STATUSES.join(','),
        page: 1,
        pageSize: QUEUE_PAGE_SIZE,
      })) as { items?: WhitelistApplicationView[]; total?: number } | undefined
      const items = result?.items ?? []
      const total = result?.total ?? items.length
      setQueue(items)
      // 还有没拉回来的就如实说，别让「只有这么几条」看起来像「队列就这么多」。
      setQueueTruncated({ more: total > items.length, total })
    } catch (e) {
      setQueueError(e instanceof ApiError ? describeApiError(e.code, e.message) : '待审队列加载失败，请稍后重试。')
      setQueue([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void loadQueue() }, [loadQueue])

  // 等待时长按分钟变化，页面开着不刷新也要跟着走。
  const [, setClock] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setClock((value) => value + 1), 60000)
    return () => window.clearInterval(timer)
  }, [])

  const sortedQueue = useMemo(
    () =>
      [...queue].sort((left, right) => {
        const leftAt = new Date(left.submittedAt ?? left.createdAt).getTime()
        const rightAt = new Date(right.submittedAt ?? right.createdAt).getTime()
        return leftAt - rightAt
      }),
    [queue],
  )

  const totalPages = Math.max(1, Math.ceil(sortedQueue.length / PAGE_SIZE))
  // 处理完一条后队列变短，当前页可能已经越界，往回夹一页。
  useEffect(() => {
    if (page > totalPages) setPage(totalPages)
  }, [page, totalPages])

  const visible = sortedQueue.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const longestWait = sortedQueue[0]?.submittedAt ?? sortedQueue[0]?.createdAt ?? null

  // 选中按 id 保存；真正要操作的集合每次都从当前队列现算，
  // 队列里已消失的 id 既不计数也不会被提交，不需要再写一个清理 effect。
  const selectedApplications = sortedQueue.filter((item) => checkedIds.has(item.applicationId))

  const toggleChecked = (applicationId: string) => {
    setCheckedIds((current) => {
      const next = new Set(current)
      if (next.has(applicationId)) next.delete(applicationId)
      else next.add(applicationId)
      return next
    })
    setBulkError('')
  }

  // 全选只作用于当前页：翻页后看不见的申请若被悄悄带上，批量操作会误伤。
  const allVisibleChecked = visible.length > 0 && visible.every((item) => checkedIds.has(item.applicationId))

  const toggleAllVisible = () => {
    setCheckedIds((current) => {
      const next = new Set(current)
      if (visible.every((item) => next.has(item.applicationId))) {
        visible.forEach((item) => next.delete(item.applicationId))
      } else {
        visible.forEach((item) => next.add(item.applicationId))
      }
      return next
    })
    setBulkError('')
  }

  const invertVisible = () => {
    setCheckedIds((current) => {
      const next = new Set(current)
      visible.forEach((item) => {
        if (next.has(item.applicationId)) next.delete(item.applicationId)
        else next.add(item.applicationId)
      })
      return next
    })
    setBulkError('')
  }

  const openBulk = (kind: 'approve' | 'reject') => {
    setBulkMode(kind)
    setBulkComment(kind === 'approve' ? APPROVE_COMMENT_DEFAULT : '')
    setBulkError('')
  }

  const closeBulk = () => {
    if (bulkRunning) return
    setBulkMode(null)
    setBulkError('')
  }

  const runBulk = async (kind: 'approve' | 'reject') => {
    const targets = selectedApplications
    if (!targets.length) return
    const comment = bulkComment.trim()
    if (!comment) {
      setBulkError(kind === 'reject' ? '批量驳回必须填写理由。' : '批量通过前请填写审核意见。')
      return
    }

    const label = kind === 'approve' ? '批量通过' : '批量驳回'
    setBulkRunning(true)
    setBulkError('')
    setBulkProgress({ done: 0, total: targets.length })

    const succeeded: string[] = []
    const failures: Array<{ applicationId: string; name: string; message: string }> = []
    let blocked = 0

    // 串行而不是 Promise.all：后端没有批量端点，并发只会让失败归属变得不可读，
    // 逐条 await 还能按队列顺序把进度报给审核人。
    for (let index = 0; index < targets.length; index += 1) {
      const target = targets[index]
      try {
        const result = kind === 'approve'
          ? await approveWhitelistApplication(target.applicationId, {
              reviewComment: comment,
              reason: '白名单审核通过（批量）',
            })
          : await rejectWhitelistApplication(target.applicationId, {
              reviewComment: comment,
              reason: '白名单审核驳回（批量）',
            })
        succeeded.push(target.applicationId)
        // 审核决定写进去了但成员档案没激活：算这条成功，但要单独点出来，否则会误以为玩家已能进服。
        if (kind === 'approve' && result?.status === 'APPROVAL_BLOCKED') blocked += 1
      } catch (e) {
        failures.push({
          applicationId: target.applicationId,
          name: applicantName(target),
          message: e instanceof ApiError ? describeApiError(e.code, e.message) : '请求失败，请稍后重试。',
        })
      }
      setBulkProgress({ done: index + 1, total: targets.length })
    }

    // 只把成功的从本地队列摘掉；失败的保持原样留在列表里，审核人可以核对后重试。
    setQueue((current) => current.filter((item) => !succeeded.includes(item.applicationId)))
    setCheckedIds(new Set(failures.map((item) => item.applicationId)))

    const parts = [`${label}完成：成功 ${succeeded.length} 条，失败 ${failures.length} 条`]
    if (failures.length) {
      parts.push(`（${failures.map((item) => `申请人 ${item.name}：${item.message}`).join('；')}）`)
    }
    if (blocked) {
      parts.push(`其中 ${blocked} 条已记录通过决定，但成员档案激活失败，已转入「待人工处理」。`)
    }
    setFeedback({ tone: failures.length || blocked ? 'warn' : 'ok', text: parts.join('') })
    // 回执只讲结果，细节留在上面那条反馈里：失败项要能读到具体是哪一位、
    // 什么原因，浮窗三秒就散，承载不了。
    notify.toast(
      failures.length
        ? `${label}：成功 ${succeeded.length} 条，失败 ${failures.length} 条，失败项已留在队列里`
        : `${label}：${succeeded.length} 条已完成`,
    )
    setBulkRunning(false)
    setBulkMode(null)
  }

  const openDetail = (application: WhitelistApplicationView) => {
    setSelectedId(application.applicationId)
    // 先用列表行里的字段立即可见，详情接口回来后再补齐内部备注等字段。
    setDetail(application)
    setDetailError('')
    setExam(null)
    setExamError('')
    setActionError('')
    setAction('approve')
    setComments({ approve: APPROVE_COMMENT_DEFAULT, reject: '', supplement: '' })
  }

  useEffect(() => {
    if (!selectedId) return
    let cancelled = false
    setDetailLoading(true)
    getAdminWhitelistApplication(selectedId)
      .then((result) => { if (!cancelled) setDetail(result) })
      .catch((e: unknown) => {
        if (!cancelled) {
          setDetailError(e instanceof ApiError ? describeApiError(e.code, e.message) : '申请详情加载失败。')
        }
      })
      .finally(() => { if (!cancelled) setDetailLoading(false) })
    return () => { cancelled = true }
  }, [selectedId])

  // 考核成绩：申请行里带 scoreSummary 就直接用；没有但有 examSessionId，再拉一次阅卷详情。
  const examSessionId = detail?.examSessionId ?? null
  useEffect(() => {
    if (!examSessionId || detail?.scoreSummary) return
    let cancelled = false
    getAdminExamSession(examSessionId)
      .then((result) => { if (!cancelled) setExam(result) })
      .catch((e: unknown) => {
        if (!cancelled) {
          setExamError(e instanceof ApiError ? describeApiError(e.code, e.message) : '考核成绩加载失败。')
        }
      })
    return () => { cancelled = true }
  }, [examSessionId, detail?.scoreSummary])

  const score = detail?.scoreSummary ?? exam?.scoreSummary ?? null

  const submitAction = async (kind: ActionKind) => {
    if (!detail) return
    const comment = comments[kind].trim()
    if (!comment) {
      setActionError(kind === 'reject' ? '驳回必须填写理由。' : kind === 'approve' ? '通过前请填写审核意见。' : '请填写需要补充的材料说明。')
      return
    }
    setActing(true)
    setActionError('')
    const name = applicantName(detail)
    try {
      const body = kind === 'supplement'
        ? { publicComment: comment, reason: '白名单审核要求补充材料' }
        : {
            reviewComment: comment,
            reason: kind === 'approve' ? '白名单审核通过' : '白名单审核驳回',
          }
      const result = kind === 'approve'
        ? await approveWhitelistApplication(detail.applicationId, body)
        : kind === 'reject'
          ? await rejectWhitelistApplication(detail.applicationId, body)
          : await requestWhitelistSupplement(detail.applicationId, body)

      if (kind === 'approve' && result?.status === 'APPROVAL_BLOCKED') {
        // 审核写进去了，但成员档案激活失败：不能对审核人说「已通过」，那会让人以为玩家能进服了。
        setFeedback({ tone: 'warn', text: `已记录对 ${name} 的通过决定，但成员档案激活失败，申请已转入「待人工处理」。` })
      } else if (kind === 'approve') {
        setFeedback({ tone: 'ok', text: `已通过 ${name} 的申请。` })
      } else if (kind === 'reject') {
        setFeedback({ tone: 'ok', text: `已驳回 ${name} 的申请，理由已记录。` })
      } else {
        setFeedback({ tone: 'ok', text: `已通知 ${name} 补充材料。` })
      }
      setSelectedId(null)
      setDetail(null)
      setExam(null)
      await loadQueue()
    } catch (e) {
      setActionError(e instanceof ApiError ? describeApiError(e.code, e.message) : '操作失败，请稍后重试。')
    } finally {
      setActing(false)
    }
  }

  const useTemplate = (template: string) => {
    setComments((current) => ({ ...current, reject: template }))
    setActionError('')
  }

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="审" />
          <h1 className="font-display text-2xl text-indigo">入服审核</h1>
        </div>
        <InkStroke />
        <p className="mt-3 text-xs text-text-secondary">
          这里处理原版生电服的白名单申请。队列按提交时间从早到晚排列，等待最久的申请排在最前。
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

      {!canReview && (
        <p className="panel-ink mb-4 px-4 py-3 text-xs text-text-secondary">
          你当前的身份是协助者，可以查看申请与考核成绩；通过、驳回与要求补材料由 ADMIN 或 OWNER 执行。
        </p>
      )}

      {loading && <LoadingState />}
      {!loading && queueError && <div className="panel-ink p-4 text-sm text-cinnabar">{queueError}</div>}
      {/* 单页上限 100（后端超了直接 400，不是截断），队列更长时如实说明，
          别让人以为待审的就这么多。 */}
      {!loading && !queueError && queueTruncated.more && (
        <div className="panel-ink p-4 text-sm text-text-secondary">
          队列共 {queueTruncated.total} 条，当前列出最早的 {queue.length} 条（单页上限 100 条）。
          处理完这批后刷新即可看到后面的。
        </div>
      )}

      {!loading && !queueError && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_420px]">
          <section className="min-w-0">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-sm text-ochre">
                  待审核队列{sortedQueue.length ? `（${sortedQueue.length}）` : ''}
                </h2>
                {canReview && sortedQueue.length > 0 && (
                  <>
                    <label className="flex items-center gap-1.5 text-xs text-text-secondary">
                      {/* indeterminate 是 DOM 属性，不赋值时半选没有任何视觉反馈。 */}
                      <input
                        type="checkbox"
                        aria-label="全选本页"
                        checked={allVisibleChecked}
                        ref={(element) => {
                          if (element) {
                            element.indeterminate = !allVisibleChecked && visible.some((item) => checkedIds.has(item.applicationId))
                          }
                        }}
                        onChange={toggleAllVisible}
                        disabled={bulkRunning}
                        className="h-3.5 w-3.5 accent-ochre"
                      />
                      全选本页
                    </label>
                    <button
                      type="button"
                      onClick={invertVisible}
                      disabled={bulkRunning}
                      className="text-xs text-text-secondary underline decoration-dotted hover:text-text-primary disabled:opacity-40"
                    >
                      反选
                    </button>
                  </>
                )}
              </div>
              {longestWait && (
                <span className="text-xs text-text-muted">最长已等待 {waitingLabel(longestWait)}</span>
              )}
            </div>

            {canReview && selectedApplications.length > 0 && (
              <div className="panel-ink mb-3 px-3 py-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs text-text-primary">已选 {selectedApplications.length} 条</span>
                  <button
                    type="button"
                    onClick={() => openBulk('approve')}
                    disabled={bulkRunning}
                    className="rounded-full bg-jade/12 px-3 py-1 text-xs text-jade transition-colors hover:bg-jade/20 disabled:opacity-40"
                  >
                    批量通过
                  </button>
                  <button
                    type="button"
                    onClick={() => openBulk('reject')}
                    disabled={bulkRunning}
                    className="rounded-full bg-cinnabar/12 px-3 py-1 text-xs text-cinnabar transition-colors hover:bg-cinnabar/20 disabled:opacity-40"
                  >
                    批量驳回
                  </button>
                  <button
                    type="button"
                    onClick={() => { setCheckedIds(new Set()); setBulkMode(null); setBulkError('') }}
                    disabled={bulkRunning}
                    className="text-xs text-text-secondary underline decoration-dotted hover:text-text-primary disabled:opacity-40"
                  >
                    取消选择
                  </button>
                  {bulkRunning && (
                    <span className="text-xs text-ochre" role="status">
                      正在处理 {bulkProgress.done}/{bulkProgress.total}
                    </span>
                  )}
                </div>

                {bulkMode && (
                  <div className="mt-3 border-t border-ink-600/40 pt-3">
                    <p className="text-xs text-text-secondary">
                      批量{ACTION_LABELS[bulkMode]}，{selectedApplications.length} 条申请共用同一段
                      {bulkMode === 'reject' ? '驳回理由' : '审核意见'}，每位申请人都能看到这段内容。
                    </p>

                    {bulkMode === 'reject' && (
                      <div className="mt-2">
                        <p className="text-xs text-text-muted">常用驳回理由</p>
                        <div className="mt-1 flex flex-col gap-1">
                          {REJECT_REASON_TEMPLATES.map((template) => (
                            <button
                              key={template}
                              type="button"
                              onClick={() => { setBulkComment(template); setBulkError('') }}
                              disabled={bulkRunning}
                              className="rounded-sm bg-ink-700/60 px-2 py-1 text-left text-xs text-text-secondary hover:text-text-primary disabled:opacity-40"
                            >
                              {template}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <textarea
                      value={bulkComment}
                      onChange={(event) => { setBulkComment(event.target.value); setBulkError('') }}
                      rows={3}
                      maxLength={1000}
                      disabled={bulkRunning}
                      aria-label={bulkMode === 'reject' ? '批量驳回理由' : '批量审核意见'}
                      placeholder={bulkMode === 'reject'
                        ? '填写这批申请的共用驳回理由，玩家可以看到这段内容。'
                        : '填写这批申请的共用审核意见，玩家可以看到这段内容。'}
                      className="mt-2 w-full rounded-md border border-ink-600 bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo disabled:opacity-60"
                    />

                    {bulkError && <p className="mt-2 text-xs text-cinnabar">{bulkError}</p>}

                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void runBulk(bulkMode)}
                        disabled={bulkRunning}
                        className="rounded-full bg-ochre/12 px-4 py-1.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/20 disabled:opacity-50"
                      >
                        {bulkRunning
                          ? `正在处理 ${bulkProgress.done}/${bulkProgress.total}`
                          : `确认批量${ACTION_LABELS[bulkMode]}`}
                      </button>
                      <button
                        type="button"
                        onClick={closeBulk}
                        disabled={bulkRunning}
                        className="text-xs text-text-secondary underline decoration-dotted hover:text-text-primary disabled:opacity-40"
                      >
                        取消
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {sortedQueue.length === 0 && <EmptyState text="没有待审核的申请" />}

            {visible.map((application) => {
              const active = application.applicationId === selectedId
              const submittedAt = application.submittedAt ?? application.createdAt
              const checked = checkedIds.has(application.applicationId)
              return (
                <div
                  key={application.applicationId}
                  className={`panel-ink mb-2 flex items-start gap-2 p-3 transition-colors hover:border-indigo ${active ? 'border-indigo' : ''}`}
                >
                  {canReview && (
                    <input
                      type="checkbox"
                      aria-label={`选择 ${applicantName(application)}`}
                      checked={checked}
                      onChange={() => toggleChecked(application.applicationId)}
                      disabled={bulkRunning}
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-ochre"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => openDetail(application)}
                    aria-pressed={active}
                    className="flex min-w-0 flex-1 items-start justify-between gap-3 text-left"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm text-text-primary">
                        {applicantName(application)}
                        {application.minecraftBindingSnapshot?.minecraftId
                          ? ` · ${application.minecraftBindingSnapshot.minecraftId}`
                          : ''}
                      </p>
                      <p className="mt-1 text-xs text-text-muted">
                        提交 <TimeDisplay iso={submittedAt} /> · 已等待 {waitingLabel(submittedAt)}
                      </p>
                    </div>
                    {statusBadge(application.status)}
                  </button>
                </div>
              )
            })}

            {sortedQueue.length > PAGE_SIZE && (
              <Pagination page={page} pageSize={PAGE_SIZE} total={sortedQueue.length} onChange={setPage} />
            )}
          </section>

          <section className="min-w-0">
            {!detail && (
              <div className="panel-ink flex min-h-64 items-center justify-center p-6 text-center text-sm text-text-muted">
                选择左侧一条申请查看详情。
              </div>
            )}

            {detail && (
              <div className="panel-ink p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="truncate font-display text-lg text-text-primary">{applicantName(detail)}</h2>
                    <p className="mt-1 text-xs text-text-muted">申请 #{detail.applicationId.slice(0, 8)}</p>
                  </div>
                  {statusBadge(detail.status)}
                </div>

                {detailLoading && <p className="mt-2 text-xs text-text-muted">正在读取完整详情…</p>}
                {detailError && <p className="mt-2 text-xs text-cinnabar">{detailError}</p>}

                <div className="mt-3 divide-y divide-ink/10">
                  <Field label="服型">{SERVER_TYPE_LABELS[detail.serverType ?? ''] ?? detail.serverType ?? '未记录'}</Field>
                  <Field label="游戏账号">{detail.minecraftBindingSnapshot?.minecraftId ?? '未填写'}</Field>
                  <Field label="QQ 群昵称">{detail.qqGroupNickname || '未填写'}</Field>
                  <Field label="考核方向">{detail.reviewDirection ?? '未记录'}</Field>
                  <Field label="提交时间"><TimeDisplay iso={detail.submittedAt ?? detail.createdAt} /></Field>
                  <Field label="已等待">{waitingLabel(detail.submittedAt ?? detail.createdAt)}</Field>
                </div>

                <div className="mt-4">
                  <h3 className="font-display text-xs text-ochre">申请说明</h3>
                  {detail.materials?.length ? (
                    <ul className="mt-2 space-y-2">
                      {detail.materials.map((material, index) => (
                        <li key={material.materialId ?? `${material.title}-${index}`} className="rounded-sm bg-ink-700/60 p-2">
                          <p className="text-xs text-text-muted">{material.title ?? '未命名材料'}</p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-text-primary">{material.content ?? ''}</p>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-text-muted">申请记录中没有填写说明。</p>
                  )}
                </div>

                <div className="mt-4">
                  <h3 className="font-display text-xs text-ochre">考核成绩</h3>
                  {examError && <p className="mt-2 text-xs text-cinnabar">{examError}</p>}
                  {score ? (
                    <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
                      <div className="rounded-sm bg-ink-700/60 p-2">
                        <p className="text-xs text-text-muted">客观题</p>
                        <p className="mt-1 font-display text-lg text-text-primary">{score.objectiveScore ?? '—'}</p>
                      </div>
                      <div className="rounded-sm bg-ink-700/60 p-2">
                        <p className="text-xs text-text-muted">主观题</p>
                        <p className="mt-1 font-display text-lg text-text-primary">{score.manualScore ?? '待评'}</p>
                      </div>
                      <div className="rounded-sm bg-ink-700/60 p-2">
                        <p className="text-xs text-text-muted">总分 / 及格线</p>
                        <p className="mt-1 font-display text-lg text-text-primary">
                          {score.totalScore ?? '—'} / {score.passScore ?? '—'}
                        </p>
                      </div>
                      <div className="rounded-sm bg-ink-700/60 p-2">
                        <p className="text-xs text-text-muted">结果</p>
                        <p className={`mt-1 font-display text-lg ${score.finalPassed === true ? 'text-jade' : score.finalPassed === false ? 'text-cinnabar' : 'text-text-secondary'}`}>
                          {score.finalPassed === true ? '通过' : score.finalPassed === false ? '未通过' : '待定'}
                        </p>
                      </div>
                    </div>
                  ) : (
                    !examError && <p className="mt-2 text-sm text-text-muted">该申请没有关联的考核成绩。</p>
                  )}
                </div>

                {detail.supplementRequest && (
                  <div className="mt-4">
                    <h3 className="font-display text-xs text-ochre">补材料记录</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">
                      {detail.supplementRequest.publicComment || '未填写说明'}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">
                      要求时间 <TimeDisplay iso={detail.supplementRequest.requestedAt ?? detail.createdAt} />
                      {detail.supplementRequest.submittedAt
                        ? <> · 已补交 <TimeDisplay iso={detail.supplementRequest.submittedAt} /></>
                        : ' · 尚未补交'}
                    </p>
                  </div>
                )}

                {detail.reviewComment && (
                  <div className="mt-4">
                    <h3 className="font-display text-xs text-ochre">最近一次审核意见</h3>
                    <p className="mt-2 whitespace-pre-wrap text-sm text-text-primary">{detail.reviewComment}</p>
                    {detail.reviewerDisplayNameSnapshot && (
                      <p className="mt-1 text-xs text-text-muted">
                        审核人 {detail.reviewerDisplayNameSnapshot}
                        {detail.reviewedAt ? <> · <TimeDisplay iso={detail.reviewedAt} /></> : null}
                      </p>
                    )}
                  </div>
                )}

                {canReview && (
                  <div className="mt-5 border-t border-ink/20 pt-4">
                    <h3 className="font-display text-xs text-ochre">审核操作</h3>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {(Object.keys(ACTION_LABELS) as ActionKind[]).map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          onClick={() => { setAction(kind); setActionError('') }}
                          className={`rounded-full px-3 py-1 text-xs transition-colors ${
                            action === kind
                              ? 'bg-ochre/20 text-ochre'
                              : 'bg-ink-700 text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          {ACTION_LABELS[kind]}
                        </button>
                      ))}
                    </div>

                    {action === 'reject' && (
                      <div className="mt-3">
                        <p className="text-xs text-text-muted">常用驳回理由</p>
                        <div className="mt-1 flex flex-col gap-1">
                          {REJECT_REASON_TEMPLATES.map((template) => (
                            <button
                              key={template}
                              type="button"
                              onClick={() => useTemplate(template)}
                              className="rounded-sm bg-ink-700/60 px-2 py-1 text-left text-xs text-text-secondary hover:text-text-primary"
                            >
                              {template}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <textarea
                      value={comments[action]}
                      onChange={(event) => {
                        setComments((current) => ({ ...current, [action]: event.target.value }))
                        setActionError('')
                      }}
                      rows={3}
                      maxLength={1000}
                      aria-label={action === 'reject' ? '驳回理由' : action === 'approve' ? '审核意见' : '补材料说明'}
                      placeholder={
                        action === 'approve'
                          ? '填写审核意见，玩家可以看到这段内容。'
                          : action === 'reject'
                            ? '填写驳回理由，玩家可以看到这段内容。'
                            : '写明需要补充哪些材料，玩家可以看到这段内容。'
                      }
                      className="mt-3 w-full rounded-md border border-ink-600 bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                    />

                    {actionError && <p className="mt-2 text-xs text-cinnabar">{actionError}</p>}

                    <button
                      type="button"
                      onClick={() => void submitAction(action)}
                      disabled={acting || bulkRunning}
                      className="mt-3 rounded-full bg-ochre/12 px-5 py-1.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/20 disabled:opacity-50"
                    >
                      {acting ? '提交中…' : ACTION_CONFIRM_LABELS[action]}
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      )}
    </PageLayout>
  )
}
