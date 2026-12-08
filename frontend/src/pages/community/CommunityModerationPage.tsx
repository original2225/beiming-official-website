/**
 * 社区管理台
 *
 * 花蝉 2026-12-04：管理员的管理要有专属界面，附属于社区大模块，不能只在帖子详情里露出一小块。
 *
 * 定位：社区语境的工作台 —— 待审帖子、举报队列、待审评论三块收在一处，
 * 列表在左、处理面板在右，选中哪条就在右边展开，不用来回跳页面。
 *
 * 和后台 `/admin/reports`、`/admin/comments` 的区别：
 * 后台是站级视角（跨模块、纯队列），这里是社区视角（带帖子标题、作者、正文预览）。
 * 两者共用同一套接口，处理完都会刷新。
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ChevronRight,
  EyeOff,
  FileText,
  History,
  MessageSquare,
  Pin,
  Shield,
  Trash2,
  X,
} from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { EmptyState } from '../../components/feedback/EmptyState'
import { QuickFillChips } from '../../components/community/QuickFillChips'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ROUTES } from '../../constants/routes'
import { usePermissions } from '../../hooks/usePermissions'
import { ApiError } from '../../types/api'
import {
  approvePost,
  deleteAdminPost,
  dismissCommunityReport,
  getAdminComments,
  getAdminPosts,
  getAdminReports,
  offlineComment,
  pinPost,
  rejectComment,
  rejectPost,
  requestPostChanges,
  resolveCommunityReport,
  approveComment,
  getModerationHistory,
  type ModerationAuditPage,
} from '../../api/modules/admin'

type Tab = 'posts' | 'reports' | 'comments' | 'history'

/** 处理说明（进审计，成员看不到）的常用短语 —— 点一下填入，最后可自己写。 */
const NOTE_PRESETS = [
  '内容符合社区规范',
  '与本板块主题不符',
  '重复发帖，合并处理',
  '含不当内容，按服规处理',
]

/** 作者可见的审核意见 / 退回理由常用短语。 */
const PUBLIC_REASON_PRESETS = [
  '内容符合社区规范，通过审核。',
  '请补充帖子正文的细节，说明具体问题或过程。',
  '与本板块主题不符，请改到对应板块发布。',
  '标题或正文含不当内容，请修改后重新提交。',
]

const TABS: { key: Tab; label: string; icon: typeof FileText; hint: string }[] = [
  { key: 'posts', label: '待审帖子', icon: FileText, hint: '新发布的帖子需要过一遍' },
  { key: 'reports', label: '举报队列', icon: AlertTriangle, hint: '成员举报的内容' },
  { key: 'comments', label: '待审评论', icon: MessageSquare, hint: '机器初筛没把握的评论' },
  // 前三项是「待办」，这一项是「账本」：处置动作一旦做完就从队列里消失，
  // 没有这块，管理员第二天就说不清昨天把谁下线了。
  { key: 'history', label: '处理记录', icon: History, hint: '谁在什么时候处置了什么' },
]

const REASON_LABELS: Record<string, string> = {
  SPAM: '垃圾广告',
  HARASSMENT: '人身攻击',
  INAPPROPRIATE: '不适宜内容',
  COPYRIGHT: '版权问题',
  IMPERSONATION: '冒充他人',
  GAME_VIOLATION: '违反服务器规则',
  OTHER: '其他',
}

const STATUS_LABELS: Record<string, string> = {
  PENDING_REVIEW: '待审核',
  NEEDS_CHANGES: '待修改',
  APPROVED: '已发布',
  REJECTED: '已驳回',
  OFFLINE: '已下线',
  ARCHIVED: '已归档',
  DELETED: '已删除',
  OPEN: '待处理',
  UNDER_REVIEW: '处理中',
  RESOLVED: '已处理',
  DISMISSED: '已忽略',
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function num(value: unknown): number {
  return typeof value === 'number' ? value : 0
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : {}
}

function itemsOf(payload: unknown): Record<string, unknown>[] {
  const source = record(payload)
  const list = Array.isArray(source.items) ? source.items : Array.isArray(payload) ? payload : []
  return list.map(record)
}

function totalOf(payload: unknown): number {
  return num(record(payload).total)
}

function authorNameOf(row: Record<string, unknown>): string {
  const author = record(row.author)
  return str(author.displayNameSnapshot) || str(author.memberId) || '未知用户'
}

function describeError(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.code === 49014) return '这条已经被别人抢先处理了，刷新看看最新状态。'
    if (error.code === 49011) return '当前状态不允许这个操作。'
    if (error.code === 42003) return '缺少确认文本，操作没有执行。'
    return error.message || '操作失败。'
  }
  return '操作失败，请稍后再试。'
}

export function CommunityModerationPage() {
  const { hasRole } = usePermissions()
  // 审核 = HELPER+；置顶/删除后端只放 ADMIN/OWNER，不摆点了必 403 的按钮
  const canManage = hasRole('ADMIN')
  const [tab, setTab] = useState<Tab>('posts')
  const [rows, setRows] = useState<Record<string, unknown>[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [counts, setCounts] = useState({ posts: 0, reports: 0, comments: 0 })

  const [note, setNote] = useState('')
  const [publicReason, setPublicReason] = useState('')
  const noteRef = useRef<HTMLTextAreaElement>(null)
  const publicReasonRef = useRef<HTMLTextAreaElement>(null)
  const [busy, setBusy] = useState('')
  const [feedback, setFeedback] = useState('')

  const loadCounts = useCallback(async () => {
    const [posts, reports, comments] = await Promise.all([
      getAdminPosts({ status: 'PENDING_REVIEW', page: 1, pageSize: 1 }).catch(() => null),
      getAdminReports({ status: 'OPEN', page: 1, pageSize: 1 }).catch(() => null),
      getAdminComments({ status: 'PENDING_REVIEW', page: 1, pageSize: 1 }).catch(() => null),
    ])
    setCounts({
      posts: totalOf(posts),
      reports: totalOf(reports),
      comments: totalOf(comments),
    })
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const payload =
        tab === 'posts'
          ? await getAdminPosts({ status: 'PENDING_REVIEW', page: 1, pageSize: 30 })
          : tab === 'reports'
            ? await getAdminReports({ status: 'OPEN', page: 1, pageSize: 30 })
            : await getAdminComments({ status: 'PENDING_REVIEW', page: 1, pageSize: 30 })
      const list = itemsOf(payload)
      setRows(list)
      setSelectedId((current) => {
        if (current && list.some((row) => rowId(row) === current)) return current
        return list.length ? rowId(list[0]) : null
      })
    } catch (err) {
      setError(describeError(err))
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [tab])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    void loadCounts()
  }, [loadCounts])

  const selected = useMemo(
    () => rows.find((row) => rowId(row) === selectedId) ?? null,
    [rows, selectedId],
  )

  const run = async (label: string, action: () => Promise<unknown>) => {
    setBusy(label)
    setFeedback('')
    try {
      await action()
      setFeedback('已处理')
      setNote('')
      setPublicReason('')
      // 列表和数卡一起刷：分开 await 时实测数卡会停在旧值，
      // 处理完那条已经从队列里消失、角标却还挂着，看着像没生效。
      await Promise.all([load(), loadCounts()])
    } catch (err) {
      setFeedback(describeError(err))
    } finally {
      setBusy('')
    }
  }

  return (
    <PageLayout variant="public">
      <div className="flex flex-col gap-8">
        {/* 标题区：留白要大，不和数据挤在一行 */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-col gap-2">
            <span className="text-[0.7rem] tracking-[0.3em] text-text-muted uppercase">Community</span>
            <h1 className="font-display text-3xl text-ink-100">社区管理台</h1>
            <p className="text-sm text-text-muted max-w-xl leading-relaxed">
              审核新帖、处理举报、复查评论。选一条在右侧处理，处理完列表自动刷新。
            </p>
          </div>
          <Link to={ROUTES.BOARDS} className="btn-ink-ghost text-xs inline-flex items-center gap-2">
            <ArrowLeft size={14} />
            回到社区
          </Link>
        </div>

        {/* 数卡：只给真正需要催办的三个数 */}
        <div className="grid gap-4 sm:grid-cols-3">
          <StatCard label="待审帖子" value={counts.posts} icon={FileText} active={tab === 'posts'} onClick={() => setTab('posts')} />
          <StatCard label="待处理举报" value={counts.reports} icon={AlertTriangle} tone="danger" active={tab === 'reports'} onClick={() => setTab('reports')} />
          <StatCard label="待审评论" value={counts.comments} icon={MessageSquare} active={tab === 'comments'} onClick={() => setTab('comments')} />
        </div>

        {/* Tab */}
        <div className="flex items-center gap-1 border-b border-rim">
          {TABS.map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key)
                setSelectedId(null)
                setFeedback('')
              }}
              className={[
                'inline-flex items-center gap-2 px-4 py-2.5 text-sm border-b-2 -mb-px transition-colors',
                tab === key
                  ? 'border-ochre text-ochre'
                  : 'border-transparent text-text-muted hover:text-text-primary',
              ].join(' ')}
            >
              <Icon size={15} />
              {label}
            </button>
          ))}
        </div>

        {tab === 'history' ? (
          <ModerationHistory />
        ) : (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_400px]">
          {/* 列表 */}
          <div className="flex flex-col gap-3">
            {loading && <LoadingState text="正在取队列" />}
            {!loading && error && (
              <div className="panel-ink p-6 text-sm text-cinnabar">
                {error}
                <button type="button" onClick={() => void load()} className="ml-3 underline">
                  重试
                </button>
              </div>
            )}
            {!loading && !error && rows.length === 0 && (
              <EmptyState
                icon={<Shield size={28} />}
                title={tab === 'posts' ? '没有待审的帖子' : tab === 'reports' ? '没有待处理的举报' : '没有待审的评论'}
                text="这一块目前是干净的。"
              />
            )}
            {!loading &&
              !error &&
              rows.map((row) => (
                <button
                  key={rowId(row)}
                  type="button"
                  onClick={() => {
                    setSelectedId(rowId(row))
                    setNote('')
                    setPublicReason('')
                    setFeedback('')
                  }}
                  className={[
                    'group w-full text-left p-4 border transition-colors',
                    selectedId === rowId(row)
                      ? 'border-ochre bg-surface-elevated'
                      : 'border-rim bg-surface-elevated hover:border-ochre/60',
                  ].join(' ')}
                >
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-[0.95rem] text-text-primary leading-snug line-clamp-1">
                      {rowTitle(row, tab)}
                    </h3>
                    <ChevronRight size={16} className="shrink-0 mt-0.5 text-text-muted group-hover:text-ochre" />
                  </div>
                  <p className="mt-2 text-xs text-text-muted line-clamp-2 leading-relaxed">
                    {rowSummary(row, tab)}
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[0.7rem] text-text-muted">
                    <span>{rowAuthor(row, tab)}</span>
                    {rowCreatedAt(row) && <TimeDisplay iso={rowCreatedAt(row)} />}
                    <span className="text-ochre">{rowBadge(row, tab)}</span>
                  </div>
                </button>
              ))}
          </div>

          {/* 详情面板：就地展开，不弹窗 */}
          <aside className="lg:sticky lg:top-24 self-start">
            {!selected ? (
              <div className="panel-ink p-6 text-sm text-text-muted min-h-[220px] flex items-center justify-center">
                选左边一条查看详情
              </div>
            ) : (
              <div className="panel-ink p-5 flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <span className="text-[0.65rem] tracking-[0.25em] text-text-muted uppercase">
                    {tab === 'posts' ? '帖子' : tab === 'reports' ? '举报' : '评论'}
                  </span>
                  <h2 className="font-display text-lg text-ink-100 leading-snug">
                    {rowTitle(selected, tab)}
                  </h2>
                  <p className="text-xs text-text-muted">
                    {rowAuthor(selected, tab)} · {rowCreatedAt(selected) ? <TimeDisplay iso={rowCreatedAt(selected)} /> : '时间未知'}
                  </p>
                </div>

                <div className="text-sm text-text-secondary leading-relaxed whitespace-pre-wrap max-h-56 overflow-auto">
                  {rowSummary(selected, tab) || '（没有正文预览）'}
                </div>

                {tab === 'reports' && (
                  <div className="flex flex-col gap-1 border-t border-rim pt-4">
                    <span className="text-[0.7rem] text-text-muted">举报原因</span>
                    <span className="text-sm text-cinnabar">
                      {(REASON_LABELS[str(selected.reasonType)] ?? str(selected.reasonType)) || '未填写'}
                    </span>
                    <span className="text-[0.7rem] text-text-muted mt-1">
                      指向 {str(selected.targetType) === 'POST' ? '帖子' : '评论'} · {str(selected.targetId)}
                    </span>
                  </div>
                )}

                {/* 处理区：两个输入框分开、留足间距 */}
                <div className="flex flex-col gap-4 border-t border-rim pt-4">
                  <label className="flex flex-col gap-2">
                    <span className="text-xs text-text-muted">处理说明（进审计，成员看不到）</span>
                    <QuickFillChips
                      options={NOTE_PRESETS}
                      value={note}
                      onPick={(next) => setNote(next)}
                      onCustom={() => {
                        setNote('')
                        noteRef.current?.focus()
                      }}
                    />
                    <textarea
                      ref={noteRef}
                      value={note}
                      onChange={(event) => setNote(event.target.value)}
                      rows={3}
                      className="w-full bg-transparent border border-rim px-3 py-2 text-sm text-text-primary focus:border-ochre focus:outline-none resize-none leading-relaxed"
                      placeholder="这一条为什么这样处理"
                    />
                  </label>
                  {(tab === 'posts' || tab === 'comments') && (
                    <label className="flex flex-col gap-2">
                      <span className="text-xs text-text-muted">
                        {tab === 'posts' ? '退回理由（作者可见）' : '审核意见（作者可见）'}
                      </span>
                      <QuickFillChips
                        options={PUBLIC_REASON_PRESETS}
                        value={publicReason}
                        onPick={(next) => setPublicReason(next)}
                        onCustom={() => {
                          setPublicReason('')
                          publicReasonRef.current?.focus()
                        }}
                      />
                      <textarea
                        ref={publicReasonRef}
                        value={publicReason}
                        onChange={(event) => setPublicReason(event.target.value)}
                        rows={3}
                        className="w-full bg-transparent border border-rim px-3 py-2 text-sm text-text-primary focus:border-ochre focus:outline-none resize-none leading-relaxed"
                        placeholder="要改哪里，写清楚"
                      />
                    </label>
                  )}

                  <div className="flex flex-col gap-2">
                    {tab === 'posts' && (
                      <>
                        <ActionButton
                          label="通过审核"
                          icon={Check}
                          tone="primary"
                          busy={busy === 'approve'}
                          onClick={() =>
                            void run('approve', () =>
                              approvePost(str(selected.postId), { reason: note || '审核通过', reviewComment: publicReason || '内容符合社区规范' }),
                            )
                          }
                        />
                        <ActionButton
                          label="退回修改"
                          icon={EyeOff}
                          busy={busy === 'changes'}
                          onClick={() =>
                            void run('changes', () =>
                              requestPostChanges(str(selected.postId), { reason: note || '需要修改', reviewComment: publicReason || '请补充说明后重新提交' }),
                            )
                          }
                        />
                        <ActionButton
                          label="驳回"
                          icon={X}
                          busy={busy === 'reject'}
                          onClick={() =>
                            void run('reject', () =>
                              rejectPost(str(selected.postId), { reason: note || '不符合规范', reviewComment: publicReason || '内容不符合社区规范' }),
                            )
                          }
                        />
                        {canManage && (
                          <div className="grid grid-cols-2 gap-2 mt-1">
                            <ActionButton
                              label="置顶"
                              icon={Pin}
                              busy={busy === 'pin'}
                              onClick={() => void run('pin', () => pinPost(str(selected.postId), { reason: note || '管理员置顶' }))}
                            />
                            <ActionButton
                              label="删除"
                              icon={Trash2}
                              tone="danger"
                              busy={busy === 'delete'}
                              onClick={() =>
                                void run('delete', () =>
                                  deleteAdminPost(str(selected.postId), { reason: note || '违反社区规范' }),
                                )
                              }
                            />
                          </div>
                        )}
                      </>
                    )}

                    {tab === 'reports' && (
                      <>
                        <ActionButton
                          label="举报成立，已处理"
                          icon={Check}
                          tone="primary"
                          busy={busy === 'resolve'}
                          onClick={() =>
                            void run('resolve', () =>
                              resolveCommunityReport(str(selected.reportId), { reason: note || '举报成立' }),
                            )
                          }
                        />
                        <ActionButton
                          label="忽略这条举报"
                          icon={X}
                          busy={busy === 'dismiss'}
                          onClick={() =>
                            void run('dismiss', () =>
                              dismissCommunityReport(str(selected.reportId), { reason: note || '不构成违规' }),
                            )
                          }
                        />
                      </>
                    )}

                    {tab === 'comments' && (
                      <>
                        <ActionButton
                          label="通过审核"
                          icon={Check}
                          tone="primary"
                          busy={busy === 'c-approve'}
                          onClick={() =>
                            void run('c-approve', () =>
                              approveComment(str(selected.commentId), { reason: note || '审核通过' }),
                            )
                          }
                        />
                        <ActionButton
                          label="驳回"
                          icon={X}
                          busy={busy === 'c-reject'}
                          onClick={() =>
                            void run('c-reject', () =>
                              rejectComment(str(selected.commentId), { reason: note || '不符合规范' }),
                            )
                          }
                        />
                        <ActionButton
                          label="下线这条评论"
                          icon={EyeOff}
                          busy={busy === 'c-offline'}
                          onClick={() =>
                            void run('c-offline', () =>
                              offlineComment(str(selected.commentId), { reason: note || '不适宜内容' }),
                            )
                          }
                        />
                      </>
                    )}
                  </div>

                  {feedback && (
                    <p className={['text-xs', feedback === '已处理' ? 'text-jade' : 'text-cinnabar'].join(' ')}>
                      {feedback}
                    </p>
                  )}
                </div>
              </div>
            )}
          </aside>
        </div>
        )}
      </div>
    </PageLayout>
  )
}

function rowId(row: Record<string, unknown>): string {
  return str(row.postId) || str(row.reportId) || str(row.commentId) || JSON.stringify(row).slice(0, 24)
}

function rowTitle(row: Record<string, unknown>, tab: Tab): string {
  if (tab === 'posts') return str(row.title) || '（无标题）'
  if (tab === 'reports') return `${(REASON_LABELS[str(row.reasonType)] ?? str(row.reasonType)) || '举报'} · ${str(row.targetId)}`
  return str(row.body).slice(0, 60) || '（空评论）'
}

function rowSummary(row: Record<string, unknown>, tab: Tab): string {
  if (tab === 'posts') return str(row.summary) || str(row.body).slice(0, 160)
  if (tab === 'reports') return str(row.description) || '（举报人没写说明）'
  return str(row.body)
}

function rowAuthor(row: Record<string, unknown>, tab: Tab): string {
  if (tab === 'reports') {
    const reporter = record(row.reporter)
    return `举报人 ${str(reporter.displayNameSnapshot) || '匿名'}`
  }
  return authorNameOf(row)
}

function rowCreatedAt(row: Record<string, unknown>): string {
  return str(row.createdAt) || str(row.updatedAt)
}

function rowBadge(row: Record<string, unknown>, tab: Tab): string {
  if (tab === 'posts') return STATUS_LABELS[str(row.status)] ?? str(row.status)
  if (tab === 'reports') return REASON_LABELS[str(row.reasonType)] ?? str(row.reasonType)
  return STATUS_LABELS[str(row.status)] ?? str(row.status)
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  active,
  onClick,
}: {
  label: string
  value: number
  icon: typeof FileText
  tone?: 'danger'
  active?: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'flex flex-col gap-3 p-5 border text-left transition-colors',
        active ? 'border-ochre bg-surface-elevated' : 'border-rim bg-surface-elevated hover:border-ochre/50',
      ].join(' ')}
    >
      <span className="flex items-center gap-2 text-xs text-text-muted">
        <Icon size={14} className={tone === 'danger' ? 'text-cinnabar' : 'text-ochre'} />
        {label}
      </span>
      <span
        className={[
          'font-display text-3xl leading-none',
          tone === 'danger' && value > 0 ? 'text-cinnabar' : 'text-ink-100',
        ].join(' ')}
      >
        {value}
      </span>
    </button>
  )
}

function ActionButton({
  label,
  icon: Icon,
  onClick,
  busy,
  tone,
}: {
  label: string
  icon: typeof FileText
  onClick: () => void
  busy?: boolean
  tone?: 'primary' | 'danger'
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={onClick}
      className={[
        'w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm border transition-colors disabled:opacity-50',
        tone === 'primary'
          ? 'border-ochre text-ochre hover:bg-ochre/10'
          : tone === 'danger'
            ? 'border-rim text-text-muted hover:border-cinnabar hover:text-cinnabar'
            : 'border-rim text-text-secondary hover:border-ink-100 hover:text-text-primary',
      ].join(' ')}
    >
      <Icon size={15} />
      {busy ? '处理中…' : label}
    </button>
  )
}

/** 处置动作 → 中文。没列到的原样显示，宁可露英文也别显示成空。 */
const ACTION_LABELS: Record<string, string> = {
  COMMUNITY_POST_APPROVED: '帖子通过',
  COMMUNITY_POST_REJECTED: '帖子驳回',
  COMMUNITY_POST_NEEDS_CHANGES: '退回修改',
  COMMUNITY_POST_OFFLINE: '帖子下线',
  COMMUNITY_POST_PINNED: '置顶',
  COMMUNITY_POST_UNPINNED: '取消置顶',
  COMMUNITY_POST_DELETED: '删除帖子',
  COMMUNITY_POST_ARCHIVED: '归档',
  COMMUNITY_COMMENT_APPROVED: '评论通过',
  COMMUNITY_COMMENT_REJECTED: '评论驳回',
  COMMUNITY_COMMENT_OFFLINE: '评论下线',
  COMMUNITY_REPORT_RESOLVED: '举报成立',
  COMMUNITY_REPORT_DISMISSED: '举报忽略',
  COMMUNITY_REPORT_ASSIGNED: '举报指派',
}

const ROLE_LABELS: Record<string, string> = {
  OWNER: '站长',
  ADMIN: '管理员',
  HELPER: '协助者',
  USER: '成员',
}

/** 从 afterState 里取对象名。拿不到就退回 targetId —— 显示 ID 总比显示空白强。 */
function auditTargetName(afterState: string | null | undefined, targetId: string): string {
  if (!afterState) return targetId
  try {
    const parsed = JSON.parse(afterState) as Record<string, unknown>
    return (
      str(parsed.title) ||
      str(parsed.body).slice(0, 60) ||
      str(parsed.summary).slice(0, 60) ||
      targetId
    )
  } catch {
    return targetId
  }
}

/**
 * 处理记录：读库里的审计轨迹，不是内存队列。
 *
 * <p>三张数卡是「还有什么没做」，这张表是「已经做过的」。两者缺一，
 * 审核员都没法证明自己当天干了什么 —— 处置完的条目会立刻从队列里消失。
 */
function ModerationHistory() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<ModerationAuditPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const pageSize = 20

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError('')
    getModerationHistory({ page, pageSize })
      .then((result) => {
        if (alive) setData(result)
      })
      .catch((err: unknown) => {
        if (alive) setError(err instanceof ApiError ? err.message : '处理记录没取到，请稍后再试。')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [page])

  if (loading) return <LoadingState text="正在取处理记录" />

  if (error) {
    return (
      <div className="panel-ink p-6 text-sm text-cinnabar">
        {error}
        <button type="button" onClick={() => setPage((p) => p)} className="ml-3 underline">
          重试
        </button>
      </div>
    )
  }

  const items = data?.items ?? []
  const total = data?.total ?? 0

  if (items.length === 0) {
    return (
      <EmptyState
        icon={<History size={28} />}
        title="还没有处置记录"
        text="通过、驳回、下线、结案这类动作都会留在这里，重启也不会丢。"
      />
    )
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-baseline justify-between gap-4">
        <p className="text-sm text-text-secondary">
          一共 <span className="text-ochre font-medium">{total}</span> 条处置记录
        </p>
        <p className="text-xs text-text-muted">读的是落库的审计，不是本次运行的内存</p>
      </div>

      <div className="panel-ink divide-y divide-rim">
        {items.map((item) => (
          <article key={item.auditId} className="p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
              <span className="text-[0.95rem] text-text-primary font-medium">
                {ACTION_LABELS[item.action] ?? item.action}
              </span>
              <span className="text-xs px-2 py-0.5 border border-rim text-text-muted">
                {ROLE_LABELS[item.actorRole ?? ''] ?? item.actorRole ?? '未知身份'}
              </span>
              <span className="text-xs text-text-muted ml-auto">
                <TimeDisplay iso={item.createdAt} />
              </span>
            </div>

            <p className="text-sm text-text-secondary leading-relaxed break-words">
              {auditTargetName(item.afterState, item.targetId)}
            </p>

            {item.reason ? (
              <p className="text-xs text-text-muted leading-relaxed border-l-2 border-rim pl-3">
                {item.reason}
              </p>
            ) : null}
          </article>
        ))}
      </div>

      {(page > 1 || data?.hasMore) && (
        <div className="flex items-center justify-between gap-4">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="btn-ink-ghost text-xs disabled:opacity-40"
          >
            上一页
          </button>
          <span className="text-xs text-text-muted">第 {page} 页</span>
          <button
            type="button"
            disabled={!data?.hasMore}
            onClick={() => setPage((p) => p + 1)}
            className="btn-ink-ghost text-xs disabled:opacity-40"
          >
            下一页
          </button>
        </div>
      )}
    </div>
  )
}
