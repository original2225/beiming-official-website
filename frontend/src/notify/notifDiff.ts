/**
 * 通知差集：只把「这次才出现的」未读挑出来弹。
 *
 * 为什么必须做差集：未读列表每次拉都是同一批（可能有二十几条历史未读），
 * 直接照着弹就是刷新一次弹一遍，用户会关掉通知然后再也不看。
 * 所以本地记一份「见过的 id」，只放行新出现的。存在 localStorage 里，
 * 换标签页／刷新都算同一份，只有换账号才该重置。
 */

import type { NotificationSummary } from '../types/domain'
import type { NoticeKind, NotifyNotice } from './notifyStore'

export const SEEN_KEY = 'beiming-notif-seen'
/** 只记最近 200 条，避免 localStorage 越滚越大 */
export const SEEN_LIMIT = 200

function readSeenSafe(): string[] {
  try {
    const raw = window.localStorage.getItem(SEEN_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []
  } catch {
    // 存的东西坏了就当没记过，宁可多弹一次也不要整条链路挂住
    return []
  }
}

export function readSeen(): string[] {
  if (typeof window === 'undefined') return []
  return readSeenSafe()
}

export function writeSeen(ids: string[]): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-SEEN_LIMIT)))
  } catch {
    // 隐私模式下写不进去，忽略即可
  }
}

export function clearSeen(): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.removeItem(SEEN_KEY)
  } catch {
    // ignore
  }
}

/** 在进来的未读里，挑出本地没见过的 */
export function pickNew(items: NotificationSummary[], seen: string[]): NotificationSummary[] {
  const seenSet = new Set(seen)
  return items.filter((item) => item.notificationId.length > 0 && !seenSet.has(item.notificationId))
}

/** 合并「见过」的 id，新的排在后面，只留最近 SEEN_LIMIT 条 */
export function mergeSeen(prev: string[], incoming: NotificationSummary[]): string[] {
  const merged = [...prev]
  const known = new Set(prev)
  for (const item of incoming) {
    if (item.notificationId && !known.has(item.notificationId)) {
      known.add(item.notificationId)
      merged.push(item.notificationId)
    }
  }
  return merged.slice(-SEEN_LIMIT)
}

/**
 * 一类事走哪种颜色。这里故意不按具体细微 type 分（库里只认十个粗粒度值），
 * 只按「对我意味着什么」分三种。
 */
export function noticeKindOf(item: NotificationSummary): NoticeKind {
  const type = (item.type ?? '').toUpperCase()
  if (type === 'AUDIT' || type === 'OPS') return 'todo'
  if (type === 'ACTIVITY' || type === 'ATTENDANCE') return 'remind'
  return 'result'
}

/** 通知 → 信笺卡。actionUrl 只有后端给的真实路径才带，别自己拼。 */
export function noticeFrom(item: NotificationSummary): NotifyNotice {
  return {
    key: item.notificationId,
    title: item.title || '你有一条新通知',
    body: item.body,
    kind: noticeKindOf(item),
    to: item.actionUrl && item.actionUrl.startsWith('/') ? item.actionUrl : undefined,
    notificationId: item.notificationId,
  }
}
