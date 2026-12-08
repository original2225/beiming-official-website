/**
 * 管理员通知台
 *
 * 这里看的是**站内通知的投递流水**：谁发的、发给了谁、投递成功几条。
 * 它不是「我的消息」——我自己的通知在 `/me/notifications`。
 *
 * 为什么要有这个页面：社区举报、审核这类业务事件现在会主动发通知（`sourceModule=COMMUNITY`），
 * 但它们全都走后端系统投递，没有后台手动建的入口，所以以前压根没有地方看「到底发出去了没有」。
 */
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, RefreshCw } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { InkBanner } from '../../components/community/InkBanner'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { getAdminNotifications, getAdminUsers } from '../../api/modules/admin'
import {
  createAdminNotification,
  NOTIFICATION_TYPES,
} from '../../api/modules/notificationAdmin'
import type { AdminUserView } from '../../types/view-models'
import { formatMoment, textOf } from '../../components/content/format'
import type { AdminNotificationPage, AdminNotificationView } from '../../types/view-models'

const PAGE_SIZE = 20

/** 来源模块 → 中文。这是 `sourceModule`，和上面的 type 是两回事；未知模块原样显示，不猜。 */
const SOURCE_LABELS: Record<string, string> = {
  COMMUNITY: '社区',
  WHITELIST: '白名单',
  EXAM: '考试',
  CONTENT: '内容',
  GUIDE: '指南',
  RESOURCE: '资源',
  MATERIAL: '素材',
  ACTIVITY: '活动',
  ATTENDANCE: '考勤',
  SYSTEM: '系统',
}

/**
 * 类型 → 中文。**后端 type 只有十个合法值**（`notification_messages_type_check`：
 * SYSTEM / AUDIT / WHITELIST / EXAM / CONTENT / RESOURCE / ATTENDANCE /
 * COMMUNITY / ACTIVITY / OPS），细分语义放在 `sourceModule`，别新造细分 type。
 */
const TYPE_LABELS: Record<string, string> = {
  SYSTEM: '系统通知',
  AUDIT: '审核通知',
  WHITELIST: '白名单通知',
  EXAM: '考核通知',
  CONTENT: '内容通知',
  RESOURCE: '资源通知',
  ATTENDANCE: '考勤通知',
  COMMUNITY: '社区通知',
  ACTIVITY: '活动通知',
  OPS: '运维通知',
  // 存量数据里可能残留这几个细分值（2026-12-05 那批被 CHECK 拒掉前写进去的），
  // 展示上给个中文兜底，避免露英文。
  COMMUNITY_REPORT: '新举报提醒',
  COMMUNITY_REPORT_RESULT: '举报处理回执',
  COMMUNITY_WARNING: '违规警告',
}

export function AdminNotificationsPage() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AdminNotificationPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  // 手动发通知
  const [composing, setComposing] = useState(false)
  const [userKeyword, setUserKeyword] = useState('')
  const [candidates, setCandidates] = useState<AdminUserView[]>([])
  const [recipients, setRecipients] = useState<AdminUserView[]>([])
  const [searching, setSearching] = useState(false)
  const [draft, setDraft] = useState({
    title: '',
    body: '',
    type: 'SYSTEM',
    reason: '',
    actionUrl: '',
  })
  const [sending, setSending] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [formNotice, setFormNotice] = useState<string | null>(null)

  const load = useCallback(async (targetPage: number) => {
    setLoading(true)
    setError(null)
    try {
      const result = await getAdminNotifications({ page: targetPage, pageSize: PAGE_SIZE })
      setData(result)
    } catch (e) {
      // 失败时保留已有列表：翻页失败不该把上一页也清掉
      setError(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load(page)
  }, [page, load])

  const searchUsers = async () => {
    const keyword = userKeyword.trim()
    if (!keyword) return
    setSearching(true)
    setFormError(null)
    try {
      const data = await getAdminUsers({ keyword, page: 1, pageSize: 10 })
      setCandidates(data.items ?? [])
      if ((data.items ?? []).length === 0) setFormError('没有匹配的用户，换个关键词（用户名或昵称）。')
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '用户搜索失败')
    } finally {
      setSearching(false)
    }
  }

  const send = async () => {
    const title = draft.title.trim()
    const body = draft.body.trim()
    const reason = draft.reason.trim()
    if (recipients.length === 0) {
      setFormError('先选至少一个收件人。')
      return
    }
    if (title.length < 2 || title.length > 80) {
      setFormError('标题要 2~80 字。')
      return
    }
    if (!body) {
      setFormError('正文不能为空。')
      return
    }
    if (body.length > 2000) {
      setFormError('正文最多 2000 字。')
      return
    }
    if (!reason) {
      setFormError('原因必填，会进审计记录。')
      return
    }
    setSending(true)
    setFormError(null)
    setFormNotice(null)
    try {
      await createAdminNotification({
        title,
        body,
        type: draft.type,
        reason,
        recipientUserIds: recipients.map((item) => item.id),
        actionUrl: draft.actionUrl.trim() || undefined,
      })
      setFormNotice(`已发送给 ${recipients.length} 人。下面列表刷新后能看到投递结果。`)
      setDraft({ title: '', body: '', type: 'SYSTEM', reason: '', actionUrl: '' })
      setRecipients([])
      setCandidates([])
      setUserKeyword('')
      await load(1)
      setPage(1)
    } catch (e) {
      setFormError(e instanceof Error ? e.message : '发送失败')
    } finally {
      setSending(false)
    }
  }

  const items = data?.items ?? []
  const total = data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))
  const currentPage = Math.min(page, totalPages)

  return (
    <PageLayout variant="admin">
      <div className="mx-auto max-w-5xl">
        <InkBanner
          title="通知投递"
          seal="告"
          subtitle="站内通知的投递流水：谁触发、发给了谁、送到几条。"
        />

        {/* 系统事件会自动投递；这里补「管理员主动通知」的入口 */}
        <div className="panel-ink mb-4 p-4">
          <div className="flex items-center justify-between">
            <span className="text-sm text-text-primary">手动发通知</span>
            <button
              type="button"
              onClick={() => {
                setComposing((value) => !value)
                setFormError(null)
                setFormNotice(null)
              }}
              className="text-xs text-ochre transition-colors hover:text-indigo"
            >
              {composing ? '收起' : '展开'}
            </button>
          </div>

          {composing && (
            <div className="mt-3 flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">
                  收件人（按用户名或昵称搜，最多 200 人；必须至少一个）
                </span>
                <div className="flex gap-2">
                  <input
                    className="flex-1 border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                    placeholder="输入用户名或昵称后回车"
                    value={userKeyword}
                    onChange={(event) => setUserKeyword(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void searchUsers()
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="border border-rim px-3 py-1.5 text-xs text-ochre hover:border-ochre disabled:opacity-50"
                    disabled={searching}
                    onClick={() => void searchUsers()}
                  >
                    {searching ? '搜索中…' : '搜索'}
                  </button>
                </div>

                {candidates.length > 0 && (
                  <div className="max-h-32 overflow-auto border border-rim">
                    {candidates.map((candidate) => (
                      <button
                        key={candidate.id}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 border-b border-rim px-2 py-1.5 text-left text-xs hover:bg-surface"
                        onClick={() =>
                          setRecipients((list) =>
                            list.some((item) => item.id === candidate.id) ? list : [...list, candidate],
                          )
                        }
                      >
                        <span className="truncate text-text-primary">
                          {candidate.displayName || candidate.username}
                        </span>
                        <span className="shrink-0 text-text-muted">{candidate.username}</span>
                      </button>
                    ))}
                  </div>
                )}

                {recipients.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {recipients.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        title="点击移除"
                        className="border border-ochre/50 px-2 py-0.5 text-xs text-ochre"
                        onClick={() =>
                          setRecipients((list) => list.filter((entry) => entry.id !== item.id))
                        }
                      >
                        {item.displayName || item.username} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-text-muted">类型</span>
                  <select
                    className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                    value={draft.type}
                    onChange={(event) => setDraft({ ...draft, type: event.target.value })}
                  >
                    {NOTIFICATION_TYPES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-text-muted">标题（2~80 字）</span>
                  <input
                    className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                    value={draft.title}
                    onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  />
                </label>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">正文（最多 2000 字）</span>
                <textarea
                  className="min-h-[5rem] border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                  value={draft.body}
                  onChange={(event) => setDraft({ ...draft, body: event.target.value })}
                />
              </label>

              <div className="grid gap-2 sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-text-muted">跳转地址（可选，站内路径或 https）</span>
                  <input
                    className="border border-rim bg-transparent px-3 py-2 text-xs text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                    placeholder="/me/notifications"
                    value={draft.actionUrl}
                    onChange={(event) => setDraft({ ...draft, actionUrl: event.target.value })}
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-text-muted">原因（必填，进审计）</span>
                  <input
                    className="border border-rim bg-transparent px-3 py-2 text-xs text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                    placeholder="例如：周末维护公告"
                    value={draft.reason}
                    onChange={(event) => setDraft({ ...draft, reason: event.target.value })}
                  />
                </label>
              </div>

              {formError && <p className="text-sm text-oxblood">{formError}</p>}
              {formNotice && <p className="text-sm text-jade">{formNotice}</p>}

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  className="border border-ochre bg-ochre/10 px-4 py-2 text-sm text-ochre hover:bg-ochre/20 disabled:opacity-50"
                  disabled={sending}
                  onClick={() => void send()}
                >
                  {sending ? '发送中…' : `发送给 ${recipients.length} 人`}
                </button>
                <span className="text-xs text-text-muted">
                  发送后立即投递到对方站内通知；不满意只能重新发，通知没有撤回。
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm text-text-muted">
            {loading ? '加载中' : `共 ${total} 条`}
          </span>
          <button
            type="button"
            onClick={() => void load(currentPage)}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-md border border-rim px-3 py-1.5 text-sm text-text-secondary
              transition-colors hover:border-indigo hover:text-indigo disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            刷新
          </button>
        </div>

        {loading && !data && <LoadingState />}
        {error && !data && <ErrorState message={error} onRetry={() => void load(page)} />}
        {error && data && (
          <p className="mb-3 text-sm text-red-400">{error}（下面是上一次成功加载的结果）</p>
        )}

        {data && items.length === 0 && (
          <EmptyState
            icon={<Bell size={20} />}
            title="还没有通知"
            text="社区举报、内容审核这类事件触发时，通知会出现在这里。"
          />
        )}

        {items.length > 0 && (
          <ol className="space-y-3">
            {items.map((item) => (
              <li key={item.notificationId}>{renderItem(item)}</li>
            ))}
          </ol>
        )}

        {totalPages > 1 && (
          <div className="mt-6 flex items-center justify-between text-sm">
            <button
              type="button"
              onClick={() => setPage(Math.max(1, currentPage - 1))}
              disabled={currentPage <= 1 || loading}
              className="rounded-md border border-rim px-3 py-1.5 text-text-secondary transition-colors
                hover:border-indigo hover:text-indigo disabled:opacity-40"
            >
              上一页
            </button>
            <span className="text-text-muted">
              第 {currentPage} / {totalPages} 页
            </span>
            <button
              type="button"
              onClick={() => setPage(Math.min(totalPages, currentPage + 1))}
              disabled={currentPage >= totalPages || loading}
              className="rounded-md border border-rim px-3 py-1.5 text-text-secondary transition-colors
                hover:border-indigo hover:text-indigo disabled:opacity-40"
            >
              下一页
            </button>
          </div>
        )}
      </div>
    </PageLayout>
  )
}

function renderItem(item: AdminNotificationView) {
  const title = textOf(item.title)
  const body = textOf(item.body)
  const type = textOf(item.type)
  const source = textOf(item.sourceModule)
  const actionUrl = textOf(item.actionUrl)
  const createdBy = textOf(item.createdBy)
  const recipientTotal = item.recipientTotal ?? 0
  const delivered = item.deliveredTotal ?? 0
  const failed = item.failedTotal ?? 0
  const stamp = formatMoment(item.createdAt)

  return (
    <div className="panel-ink p-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {type && (TYPE_LABELS[type] ?? type) && (
          <span className="shrink-0 text-xs text-ochre">{TYPE_LABELS[type] ?? type}</span>
        )}
        {source && (
          <span className="shrink-0 text-xs text-text-muted">{SOURCE_LABELS[source] ?? source}</span>
        )}
        <h3 className="font-display text-base text-text-primary">{title || '无标题'}</h3>
      </div>

      {body && <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{body}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
        <span>
          收件人 {recipientTotal} 人 · 送达 {delivered}
          {failed > 0 && <span className="text-red-400"> · 失败 {failed}</span>}
        </span>
        {createdBy && <span>触发者 {createdBy === 'system' ? '系统' : createdBy}</span>}
        {stamp && <span>{stamp}</span>}
      </div>

      {actionUrl && (
        // 站内路由走 Link（不整页刷新）；外部地址才用 a
        actionUrl.startsWith('/') ? (
          <Link to={actionUrl} className="mt-2 inline-block text-xs text-ochre transition-colors hover:text-indigo">
            前往处理 →
          </Link>
        ) : (
          <a href={actionUrl} className="mt-2 inline-block text-xs text-ochre transition-colors hover:text-indigo">
            前往处理 →
          </a>
        )
      )}
    </div>
  )
}