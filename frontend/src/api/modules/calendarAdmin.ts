/**
 * 日历事件后台接口。
 *
 * 契约要点（CalendarModule.validateEventBody）：
 * - 一律要 reason；title 2~100、summary 1~300、description ≤5000；
 * - type 六选一，visibility 三选一；
 * - sourceType 只允许 MANUAL（CHANGELOG 由更新日志同步生成，不能在日历里手建）；
 * - startAt / endAt 必须是可被 Instant.parse 的完整时间，且 endAt 晚于 startAt。
 */
import { get, patch, post } from '../client'
import * as ep from '../endpoints'

export type CalendarEventType =
  | 'ACTIVITY'
  | 'MAINTENANCE'
  | 'ENGINEERING_MILESTONE'
  | 'VOTE_DEADLINE'
  | 'VERSION_RELEASE'
  | 'SERVER_SCHEDULE'

export type CalendarTransitionState = 'submit' | 'approve' | 'reject' | 'publish' | 'offline' | 'archive' | 'delete'

export interface AdminCalendarEvent {
  eventId: string
  title: string
  summary?: string | null
  description?: string | null
  type: string
  visibility: string
  status: string
  sourceType?: string
  startAt: string
  endAt: string
  timezone?: string
  labels?: string[]
}

export interface CalendarEventBody {
  reason: string
  title?: string
  summary?: string
  description?: string
  type?: string
  visibility?: string
  startAt?: string
  endAt?: string
  idempotencyKey?: string
}

export const listAdminEvents = (params?: Record<string, string | number | boolean | undefined>) =>
  get<{ items: AdminCalendarEvent[]; page?: number; pageSize?: number; total?: number }>(
    ep.calendar.adminEvents(),
    { params },
  )

export const getAdminEvent = (eventId: string) =>
  get<AdminCalendarEvent | { event: AdminCalendarEvent }>(ep.calendar.adminEvent(eventId))

export const createAdminEvent = (body: CalendarEventBody) =>
  post<AdminCalendarEvent>(ep.calendar.adminEvents(), {
    ...body,
    idempotencyKey: body.idempotencyKey ?? `cal-${body.title ?? 'new'}-${Date.now()}`,
  })

export const updateAdminEvent = (eventId: string, body: CalendarEventBody) =>
  patch<AdminCalendarEvent>(ep.calendar.adminEvent(eventId), body)

/**
 * 状态流转。注意 `offline` 额外要 `publicReason`（下线的公开说明），
 * 只给 reason 会 400/40001 —— 这一条是实测踩出来的。
 */
export const transitionAdminEvent = (
  eventId: string,
  action: CalendarTransitionState,
  reason: string,
  publicReason?: string,
) => {
  const base = ep.calendar.adminEvent(eventId)
  if (action === 'submit') return post<AdminCalendarEvent>(`${base}/submit`, { reason })
  if (action === 'offline') {
    return patch<AdminCalendarEvent>(`${base}/offline`, { reason, publicReason: publicReason || reason })
  }
  return patch<AdminCalendarEvent>(`${base}/${action}`, { reason })
}
