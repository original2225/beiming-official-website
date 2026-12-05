/**
 * 通知中心 — 未读数、状态/类型筛选、标记已读与归档
 *
 * 后端 `GET /notifications/me` 默认不返回已归档与已过期通知，状态用
 * `UNREAD|READ|ARCHIVED` 表达（已由 account.ts 归一成 read/archived）。
 * 未登录或 token 失效返回 401/41000：这里给登录引导，不冒充「暂无通知」。
 */
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bell, Check, Archive } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import {
  archiveNotification,
  getMyNotifications,
  getUnreadCount,
  markAllNotificationsRead,
  markNotificationRead,
} from '../../api/modules/account'
import { describeApiError } from '../../api/errorMessages'
import { ROUTES } from '../../constants/routes'
import { useNotifyStore } from '../../notify/notifyStore'
import type { NotificationSummary } from '../../types/domain'
import type { PageResult } from '../../types/api'

const STATUS_OPTIONS = [
  { value: '', label: '全部（未归档）' },
  { value: 'UNREAD', label: '未读' },
  { value: 'READ', label: '已读' },
  { value: 'ARCHIVED', label: '已归档' },
] as const

const TYPE_LABEL: Record<string, string> = {
  SYSTEM: '系统',
  AUDIT: '审计',
  WHITELIST: '白名单',
  EXAM: '考核',
  CONTENT: '内容',
  RESOURCE: '资源',
  ATTENDANCE: '考勤',
  COMMUNITY: '社区',
  ACTIVITY: '活动',
  OPS: '运维',
}

const RISK_LABEL: Record<string, string> = { LOW: '低', MEDIUM: '中', HIGH: '高', CRITICAL: '严重' }

function isLoginError(code?: number) {
  return code === 41000 || code === 41001 || code === 41003
}

export function NotificationPage() {
  const { page, pageSize, goTo, reset } = usePagination({ defaultPageSize: 20 })
  const { data, loading, error, run, reset: resetRequest } =
    useRequest<PageResult<NotificationSummary>>()
  const { data: unread, run: runUnread } = useRequest<{ unreadCount: number }>()
  const [status, setStatus] = useState('')
  const [type, setType] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  useEffect(() => {
    runUnread(() => getUnreadCount())
  }, [runUnread])

  /**
   * 未读数同步到公共 store：侧栏「通知」徽标读的是那一份。
   * 这里读、那里显示 —— 各存一份迟早对不上（读完一条侧栏还挂着旧数字）。
   */
  const setUnread = useNotifyStore((state) => state.setUnread)
  useEffect(() => {
    if (typeof unread?.unreadCount === 'number') setUnread(unread.unreadCount)
  }, [unread, setUnread])

  useEffect(() => {
    run(() =>
      getMyNotifications({
        page,
        pageSize,
        status: status || undefined,
        type: type || undefined,
      }),
    )
  }, [run, page, pageSize, status, type])

  const refreshUnread = () => runUnread(() => getUnreadCount())

  const handleMarkRead = async (notification: NotificationSummary) => {
    setBusyId(notification.notificationId)
    setActionError(null)
    try {
      await markNotificationRead(notification.notificationId)
      // 页面上读过了，右上角那张卡还挂着就是两份状态
      useNotifyStore.getState().dismissNotice(notification.notificationId)
      run(() =>
        getMyNotifications({ page, pageSize, status: status || undefined, type: type || undefined }),
      )
      refreshUnread()
    } catch (e) {
      const apiError = e as { code?: number; message?: string }
      setActionError(
        apiError?.code === 43311
          ? '这条通知已经归档，不能再标记为已读。'
          : apiError?.code != null
            ? describeApiError(apiError.code, apiError.message)
            : '操作失败，请稍后重试。',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleArchive = async (notification: NotificationSummary) => {
    setBusyId(notification.notificationId)
    setActionError(null)
    try {
      await archiveNotification(notification.notificationId)
      run(() =>
        getMyNotifications({ page, pageSize, status: status || undefined, type: type || undefined }),
      )
      refreshUnread()
    } catch (e) {
      const apiError = e as { code?: number; message?: string }
      setActionError(
        apiError?.code != null
          ? describeApiError(apiError.code, apiError.message)
          : '归档失败，请稍后重试。',
      )
    } finally {
      setBusyId(null)
    }
  }

  const handleMarkAll = async () => {
    setBusyId('__all__')
    setActionError(null)
    try {
      await markAllNotificationsRead()
      useNotifyStore.getState().clearNotices()
      reset()
      run(() => getMyNotifications({ page: 1, pageSize, status: status || undefined, type: type || undefined }))
      refreshUnread()
    } catch (e) {
      const apiError = e as { code?: number; message?: string }
      setActionError(
        apiError?.code != null
          ? describeApiError(apiError.code, apiError.message)
          : '全部标记已读失败，请稍后重试。',
      )
    } finally {
      setBusyId(null)
    }
  }

  const loginRequired = error ? isLoginError(error.code) : false
  const filtered = Boolean(status || type)
  const unreadCount = unread?.unreadCount ?? 0

  return (
    <PageLayout variant="account">
      <div className="mb-6">
        <div className="flex items-center justify-between gap-3 mb-2 flex-wrap">
          <div className="flex items-center gap-3">
            <Seal text="消" />
            <h1 className="font-display text-2xl text-indigo">通知中心</h1>
            {unreadCount > 0 && (
              <span className="text-[11px] px-2 py-0.5 bg-cinnabar/15 text-cinnabar border border-cinnabar/40">
                {unreadCount} 条未读
              </span>
            )}
          </div>
          <button
            onClick={handleMarkAll}
            disabled={busyId === '__all__' || unreadCount === 0}
            className="btn-ink-ghost text-xs disabled:opacity-40"
          >
            全部标记已读
          </button>
        </div>
        <InkStroke />
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value)
            reset()
          }}
          aria-label="按状态筛选"
          className="bg-surface border border-rim text-text-primary px-2 py-1.5 text-xs outline-none focus:border-indigo"
        >
          {STATUS_OPTIONS.map((option) => (
            <option key={option.value || 'all'} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value)
            reset()
          }}
          aria-label="按类型筛选"
          className="bg-surface border border-rim text-text-primary px-2 py-1.5 text-xs outline-none focus:border-indigo"
        >
          <option value="">全部类型</option>
          {Object.entries(TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {filtered && (
          <button
            onClick={() => {
              setStatus('')
              setType('')
              reset()
            }}
            className="text-xs text-ochre hover:text-indigo"
          >
            清除筛选
          </button>
        )}
      </div>

      {actionError && <p className="text-xs text-cinnabar mb-3">{actionError}</p>}

      {loading && <LoadingState />}

      {!loading && loginRequired && (
        <div className="panel-ink p-5 text-center">
          <p className="text-sm text-text-secondary">登录后才能查看你的站内通知。</p>
          <Link
            to={`${ROUTES.LOGIN}?next=${encodeURIComponent(ROUTES.NOTIFICATIONS)}`}
            className="btn-ink text-xs px-4 py-1.5 mt-3 inline-block"
          >
            去登录
          </Link>
        </div>
      )}

      {!loading && error && !loginRequired && (
        <ErrorState
          message={
            error.code < 0
              ? '网络异常，请检查连接后重试'
              : describeApiError(error.code, error.message)
          }
          onRetry={() => {
            resetRequest()
            run(() =>
              getMyNotifications({
                page,
                pageSize,
                status: status || undefined,
                type: type || undefined,
              }),
            )
          }}
        />
      )}

      {!loading && !error && !data?.items.length && (
        <EmptyState
          icon={<Bell size={26} />}
          title={filtered ? '没有符合条件的通知' : '还没有通知'}
          text={
            filtered
              ? '换个状态或类型再试，也可以清除筛选查看全部。'
              : '入服审核、考核、内容审核等消息会推送到这里。'
          }
        />
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <ul className="space-y-2">
          {data.items.map((notification) => {
            const busy = busyId === notification.notificationId
            return (
              <li
                key={notification.notificationId}
                className={`panel-ink p-3 flex items-start justify-between gap-3 border-l-2 ${
                  notification.read ? 'border-l-transparent' : 'border-l-ochre'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p
                      className={`text-sm ${
                        notification.read ? 'text-text-secondary' : 'text-text-primary font-medium'
                      }`}
                    >
                      {notification.title}
                    </p>
                    {notification.type && (
                      <span className="text-[10px] px-1.5 py-0.5 border border-rim text-ochre">
                        {TYPE_LABEL[notification.type] ?? notification.type}
                      </span>
                    )}
                    {notification.riskLevel && notification.riskLevel !== 'LOW' && (
                      <span className="text-[10px] px-1.5 py-0.5 border border-cinnabar/40 text-cinnabar">
                        风险{ RISK_LABEL[notification.riskLevel] ?? notification.riskLevel }
                      </span>
                    )}
                  </div>
                  {notification.body && (
                    <p className="text-xs text-text-muted mt-1 line-clamp-2">{notification.body}</p>
                  )}
                  <div className="flex items-center gap-3 text-[11px] text-text-muted mt-1.5">
                    <TimeDisplay iso={notification.createdAt} />
                    {notification.actionUrl && (
                      <a
                        href={notification.actionUrl}
                        className="text-ochre hover:text-indigo"
                        rel="noreferrer"
                      >
                        查看详情
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {!notification.read && (
                    <button
                      onClick={() => handleMarkRead(notification)}
                      disabled={busy}
                      className="btn-ink-ghost text-[11px] px-2 py-1 flex items-center gap-1 disabled:opacity-40"
                    >
                      <Check size={12} />
                      标记已读
                    </button>
                  )}
                  {!notification.archived && (
                    <button
                      onClick={() => handleArchive(notification)}
                      disabled={busy}
                      className="text-[11px] text-text-muted hover:text-cinnabar flex items-center gap-1 disabled:opacity-40"
                    >
                      <Archive size={12} />
                      归档
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {!loading && !error && data && data.total > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />
      )}
    </PageLayout>
  )
}
