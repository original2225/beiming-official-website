/**
 * 通知后台写接口 —— 管理员手动建站内通知。
 *
 * 必填：`recipientUserIds`（1~200 人，去重后计数）、`title`（2~80）、`body`（1~2000）、
 * `type`（10 种枚举）、`reason`（1~200，进审计）。`actionUrl` 只能是站内路径或 https。
 */
import { post } from '../client'

export const NOTIFICATION_TYPES: Array<{ value: string; label: string }> = [
  { value: 'SYSTEM', label: '系统' },
  { value: 'AUDIT', label: '审核' },
  { value: 'WHITELIST', label: '白名单' },
  { value: 'EXAM', label: '考试' },
  { value: 'CONTENT', label: '内容' },
  { value: 'RESOURCE', label: '资源' },
  { value: 'ATTENDANCE', label: '考勤' },
  { value: 'COMMUNITY', label: '社区' },
  { value: 'ACTIVITY', label: '活动' },
  { value: 'OPS', label: '运维' },
]

export interface AdminNotificationDraft {
  title: string
  body: string
  type: string
  reason: string
  recipientUserIds: string[]
  actionUrl?: string
}

export async function createAdminNotification(payload: AdminNotificationDraft) {
  return post<unknown>('/api/v1/notifications/admin/messages', {
    ...payload,
    idempotencyKey: `manual-${payload.type}-${Date.now()}`,
  })
}
