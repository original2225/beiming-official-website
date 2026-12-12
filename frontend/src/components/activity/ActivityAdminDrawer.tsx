/**
 * 活动后台抽屉 —— 详情页右上角「管理」打开的右侧面板。
 *
 * 只做两件事：推状态、管报名。新建在列表页的「新建活动」里，不塞进这里。
 * 动作按当前状态给（后端不接受就 409/49610，前端先按状态机过滤一遍，
 * 少一点「点了才知道不行」）。
 *
 * 权限：HELPER 能推审核链和报名；publish / offline / archive / delete 要 ADMIN。
 */
import { useCallback, useEffect, useState } from 'react'
import { SideDrawer } from '../common/SideDrawer'
import {
  approveAdminActivity,
  archiveAdminActivity,
  checkInAdminRegistration,
  closeRegistrationAdminActivity,
  completeAdminActivity,
  confirmAdminRegistration,
  deleteAdminActivity,
  getAdminActivity,
  listAdminRegistrations,
  offlineAdminActivity,
  openRegistrationAdminActivity,
  publishAdminActivity,
  rejectAdminActivity,
  rejectAdminRegistration,
  requestChangesAdminActivity,
  startAdminActivity,
  submitAdminActivity,
  type AdminActivity,
  type AdminRegistration,
} from '../../api/modules/activityAdmin'
import { activityStatusLabel } from '../content/format'

interface Props {
  activityId: string
  onClose: () => void
  onChanged: () => void
  canAdmin: boolean
}

type Action = {
  key: string
  label: string
  tone?: 'primary' | 'danger'
  fn: () => Promise<unknown>
}

const REGISTRATION_STATUS_LABEL: Record<string, string> = {
  SUBMITTED: '待确认',
  WAITLISTED: '候补',
  CONFIRMED: '已确认',
  CHECKED_IN: '已签到',
  CANCELED: '已取消',
  REJECTED: '已拒绝',
  NO_SHOW: '未到场',
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '操作失败')
  }
  return '操作失败'
}

/** 按状态给出可执行的动作，和后端 transition 的 from 列表一一对应 */
function actionsFor(activityId: string, status: string, canAdmin: boolean): Action[] {
  const list: Action[] = []
  if (['DRAFT', 'NEEDS_CHANGES', 'REJECTED'].includes(status)) {
    list.push({ key: 'submit', label: '提交审核', tone: 'primary', fn: () => submitAdminActivity(activityId) })
  }
  if (status === 'PENDING_REVIEW') {
    list.push({ key: 'approve', label: '通过', tone: 'primary', fn: () => approveAdminActivity(activityId) })
    list.push({ key: 'reject', label: '驳回', fn: () => rejectAdminActivity(activityId) })
    list.push({ key: 'changes', label: '要求修改', fn: () => requestChangesAdminActivity(activityId) })
  }
  if (status === 'APPROVED' && canAdmin) {
    list.push({
      key: 'publish',
      label: '发布（同时开放报名）',
      tone: 'primary',
      fn: () => publishAdminActivity(activityId),
    })
  }
  if (status === 'PUBLISHED') {
    list.push({ key: 'open', label: '开放报名', fn: () => openRegistrationAdminActivity(activityId) })
    list.push({ key: 'start', label: '开始活动', fn: () => startAdminActivity(activityId) })
  }
  if (status === 'REGISTRATION_OPEN') {
    list.push({ key: 'close', label: '关闭报名', fn: () => closeRegistrationAdminActivity(activityId) })
    list.push({ key: 'start', label: '开始活动', fn: () => startAdminActivity(activityId) })
  }
  if (status === 'REGISTRATION_CLOSED') {
    list.push({ key: 'start', label: '开始活动', fn: () => startAdminActivity(activityId) })
  }
  if (status === 'RUNNING') {
    list.push({ key: 'complete', label: '结束活动', tone: 'primary', fn: () => completeAdminActivity(activityId) })
  }
  if (canAdmin && !['OFFLINE', 'ARCHIVED', 'DELETED'].includes(status)) {
    list.push({ key: 'offline', label: '下线', fn: () => offlineAdminActivity(activityId) })
    list.push({ key: 'archive', label: '归档', fn: () => archiveAdminActivity(activityId) })
  }
  if (canAdmin && status !== 'DELETED') {
    list.push({ key: 'delete', label: '删除', tone: 'danger', fn: () => deleteAdminActivity(activityId) })
  }
  return list
}

export function ActivityAdminDrawer({ activityId, onClose, onChanged, canAdmin }: Props) {
  const [activity, setActivity] = useState<AdminActivity | null>(null)
  const [registrations, setRegistrations] = useState<AdminRegistration[]>([])
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const detail = await getAdminActivity(activityId)
      setActivity(detail.activity)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
    try {
      const page = await listAdminRegistrations(activityId, { page: 1, pageSize: 50 })
      setRegistrations((page?.items ?? []) as AdminRegistration[])
    } catch {
      setRegistrations([])
    }
  }, [activityId])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const apply = async (fn: () => Promise<unknown>) => {
    setBusy(true)
    setError(null)
    try {
      await fn()
      await refresh()
      onChanged()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  const status = activity?.status ?? ''
  const actions = actionsFor(activityId, status, canAdmin)

  return (
    <SideDrawer
      title="管理活动"
      description={activity ? `${activity.title} · ${activityStatusLabel(status)}` : '正在读取…'}
      onClose={onClose}
      widthClass="max-w-[620px]"
    >
      {loading && <p className="text-[12.5px] text-text-muted">读取中…</p>}
      {error && (
        <p className="mb-3 rounded-sm border border-oxblood/40 px-2 py-1.5 text-[12.5px] text-oxblood">{error}</p>
      )}

      {!loading && activity && (
        <div className="space-y-5">
          <section>
            <h3 className="mb-2 text-[11px] tracking-[0.14em] text-text-muted">状态推进</h3>
            <div className="flex flex-wrap gap-2">
              {actions.map((action) => (
                <button
                  key={action.key}
                  type="button"
                  disabled={busy}
                  className={
                    action.tone === 'danger'
                      ? 'rounded-sm border border-oxblood/50 px-3 py-1 text-[12.5px] text-oxblood disabled:opacity-40'
                      : action.tone === 'primary'
                        ? 'btn-ink px-3 py-1 text-[12.5px] disabled:opacity-40'
                        : 'rounded-sm border border-rim px-3 py-1 text-[12.5px] text-text-secondary hover:border-indigo hover:text-indigo disabled:opacity-40'
                  }
                  onClick={() => void apply(action.fn)}
                >
                  {action.label}
                </button>
              ))}
              {actions.length === 0 && (
                <p className="text-[12.5px] text-text-muted">当前状态没有可执行的动作。</p>
              )}
            </div>
            {canAdmin && (
              <p className="mt-2 text-[11px] text-text-muted">
                发布后状态直接变成「报名开放」，不需要再点一次开放报名。删除不可恢复。
              </p>
            )}
          </section>

          <section>
            <div className="mb-2 flex items-baseline justify-between">
              <h3 className="text-[11px] tracking-[0.14em] text-text-muted">报名名单</h3>
              <span className="text-[11.5px] text-text-muted">{registrations.length} 条</span>
            </div>
            {registrations.length === 0 && <p className="text-[12.5px] text-text-muted">还没有人报名。</p>}
            <ul className="space-y-1.5">
              {registrations.map((registration) => (
                <li
                  key={registration.registrationId}
                  className="flex flex-wrap items-center gap-2 rounded-sm border border-rim px-2.5 py-1.5 text-[12.5px]"
                >
                  <span className="min-w-0 flex-1 truncate text-text-primary">
                    {registration.displayName || registration.minecraftId || registration.userId || '成员'}
                  </span>
                  <span className="text-[11.5px] text-text-muted">
                    {REGISTRATION_STATUS_LABEL[registration.status] ?? registration.status}
                  </span>
                  {['SUBMITTED', 'WAITLISTED'].includes(registration.status) && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        className="text-[12px] text-indigo disabled:opacity-40"
                        onClick={() => void apply(() => confirmAdminRegistration(registration.registrationId))}
                      >
                        确认
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        className="text-[12px] text-oxblood disabled:opacity-40"
                        onClick={() => void apply(() => rejectAdminRegistration(registration.registrationId))}
                      >
                        拒绝
                      </button>
                    </>
                  )}
                  {['CONFIRMED', 'WAITLISTED'].includes(registration.status) && (
                    <button
                      type="button"
                      disabled={busy}
                      className="text-[12px] text-jade disabled:opacity-40"
                      onClick={() => void apply(() => checkInAdminRegistration(registration.registrationId))}
                    >
                      签到
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </SideDrawer>
  )
}
