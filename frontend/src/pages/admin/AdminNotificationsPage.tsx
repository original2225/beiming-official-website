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
import { getAdminNotifications } from '../../api/modules/admin'
import { formatMoment, textOf } from '../../components/content/format'
import type { AdminNotificationPage, AdminNotificationView } from '../../types/view-models'

const PAGE_SIZE = 20

/** 来源模块 → 中文。未知模块原样显示，不猜。 */
const SOURCE_LABELS: Record<string, string> = {
  COMMUNITY: '社区',
  WHITELIST: '白名单',
  EXAM: '考试',
  CONTENT: '内容',
  SYSTEM: '系统',
}

/** 类型 → 中文。后端 type 是自由字符串，这里只覆盖已知的。 */
const TYPE_LABELS: Record<string, string> = {
  COMMUNITY_REPORT: '新举报提醒',
  COMMUNITY_REPORT_RESULT: '举报处理回执',
  COMMUNITY_WARNING: '违规警告',
}

export function AdminNotificationsPage() {
  const [page, setPage] = useState(1)
  const [data, setData] = useState<AdminNotificationPage | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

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