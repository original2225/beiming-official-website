/**
 * 公开内容字段归一 —— 公告 / 更新日志 / 活动 / 日历四个页面共用。
 *
 * 为什么不直接照 types/domain.ts 声明的字段读：
 * 后端公开视图与前端声明已经出现漂移（详见交接说明），例如
 *   · content 的分类返回的是 `{ categoryId, name }` 对象，不是字符串；
 *   · activity / calendar 的时间字段是 `startAt` / `endAt`，不是 `startTime` / `endTime`；
 *   · activity 没有 `registrationOpen`，只有报名窗口的两个时间点。
 * 页面是渲染层，不能因为一个字段类型写错就整页白屏，所以统一在这一层做兼容读取，
 * 同时把「后端实际形状」集中到一处，之后补类型时只需要改这里。
 */

/** 从字符串 / 数字 / {name|title|label} 对象里取可展示文本；取不到返回空串 */
export function textOf(value: unknown): string {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    for (const key of ['name', 'title', 'label', 'value']) {
      const candidate = record[key]
      if (typeof candidate === 'string' && candidate.trim()) return candidate
    }
  }
  return ''
}

/** 只接受字符串形式的 ISO 时间，其余一律当缺失，避免把对象塞进 <time> */
export function isoOf(value: unknown): string {
  return typeof value === 'string' && value.trim() ? value : ''
}

function toDate(value: unknown): Date | null {
  const iso = isoOf(value)
  if (!iso) return null
  const date = new Date(iso)
  return Number.isNaN(date.getTime()) ? null : date
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 日期（YYYY-MM-DD），无效值返回空串 */
export function formatDay(value: unknown): string {
  const date = toDate(value)
  if (!date) return ''
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** 日期时间（YYYY-MM-DD HH:mm），无效值返回空串 */
export function formatMoment(value: unknown): string {
  const date = toDate(value)
  if (!date) return ''
  return `${formatDay(value)} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/**
 * 起止时间：同一天只写一次日期（2026-12-05 20:00 — 22:00），
 * 跨天则两端都写全，避免读者误判结束日期。
 */
export function formatRange(start: unknown, end: unknown): string {
  const from = toDate(start)
  const to = toDate(end)
  if (!from && !to) return ''
  if (!from) return formatMoment(end)
  if (!to) return formatMoment(start)
  const sameDay = formatDay(start) === formatDay(end)
  return sameDay
    ? `${formatMoment(start)} — ${pad(to.getHours())}:${pad(to.getMinutes())}`
    : `${formatMoment(start)} — ${formatMoment(end)}`
}

/** 分类对象数组：后端 /content/categories 返回 { items: [{ categoryId, name }] } */
export interface CategoryOption {
  categoryId: string
  name: string
  /** 分类的 slug；公告按 `notice-` 前缀筛自己的那套，指南章节是 `guide-` */
  slug: string
}

/**
 * 分类是 content 与 guide 共用一张表（`content_categories`），guid 章节都带 `guide-` 前缀。
 * 公告只认自己那套 `notice-` 前缀，别把「2-原版群组服」这类指南章节名漏到公告页。
 */
export const NOTICE_CATEGORY_PREFIX = 'notice-'

export function categoriesOf(payload: unknown): CategoryOption[] {
  if (!payload || typeof payload !== 'object') return []
  const items = (payload as { items?: unknown }).items
  if (!Array.isArray(items)) return []
  return items
    .map((item) => {
      const record = (item ?? {}) as Record<string, unknown>
      return {
        categoryId: textOf(record.categoryId),
        name: textOf(record.name),
        slug: textOf(record.slug),
      }
    })
    .filter((item) => item.categoryId && item.name)
}

/** 标签既可能是字符串数组，也可能是 {name|slug} 对象数组；只保留有名字的 */
export function tagsOf(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.map(textOf).filter(Boolean)
}

/** 活动状态文案。后端状态机比通用 Status 多，这里给全，未知值原样展示而不是留空 */
const ACTIVITY_STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  NEEDS_CHANGES: '待修改',
  REJECTED: '已驳回',
  APPROVED: '已批准',
  PUBLISHED: '已发布',
  REGISTRATION_OPEN: '报名中',
  REGISTRATION_CLOSED: '报名截止',
  RUNNING: '进行中',
  COMPLETED: '已结束',
  RESULT_PUBLISHED: '结果已公布',
  CANCELLED: '已取消',
  ARCHIVED: '已归档',
}

export function activityStatusLabel(status: unknown): string {
  const key = textOf(status)
  return ACTIVITY_STATUS_LABELS[key] ?? key
}

/** 更新日志的发布类型。后端枚举固定为这八项 */
export const CHANGELOG_TYPES: Array<{ value: string; label: string }> = [
  { value: 'SERVER_VERSION', label: '服务端版本' },
  { value: 'PLUGIN_CHANGE', label: '插件变更' },
  { value: 'RULE_CHANGE', label: '规则调整' },
  { value: 'RESOURCE_PACK', label: '资源包' },
  { value: 'MAP_UPDATE', label: '地图更新' },
  { value: 'MAINTENANCE', label: '维护' },
  { value: 'SECURITY', label: '安全' },
  { value: 'OTHER', label: '其他' },
]

export function changelogTypeLabel(type: unknown): string {
  const key = textOf(type)
  return CHANGELOG_TYPES.find((item) => item.value === key)?.label ?? key
}

const IMPACT_LABELS: Record<string, string> = {
  LOW: '低',
  MEDIUM: '中',
  HIGH: '高',
  CRITICAL: '严重',
}

export function impactLabel(level: unknown): string {
  const key = textOf(level)
  return IMPACT_LABELS[key] ?? key
}

/**
 * 报名是否开放：后端只给报名窗口的两个时间点，没有布尔开关。
 * 窗口缺一端时按「不限制」处理（只要没到截止时间就算开放）。
 */
export function isRegistrationOpen(openAt: unknown, closeAt: unknown, now = Date.now()): boolean {
  const start = toDate(openAt)
  const end = toDate(closeAt)
  if (start && now < start.getTime()) return false
  if (end && now > end.getTime()) return false
  return true
}

/**
 * 活动是否正在报名 —— 状态和时间**双条件**。
 *
 * 后端 `ActivityRecord#isRegistrationOpen(Instant)` 是先卡 `status == REGISTRATION_OPEN`
 * 再看时间窗口；前端只比时间的话，已进入 RUNNING / PUBLISHED 的活动会被错标成「报名中」，
 * 用户点进去必然撞 49612。两处（列表、详情）都走这个函数，别再各写一份。
 */
export function isActivityRegistrationOpen(
  status: unknown,
  openAt: unknown,
  closeAt: unknown,
  now = Date.now(),
): boolean {
  if (String(status ?? '').trim() !== 'REGISTRATION_OPEN') return false
  return isRegistrationOpen(openAt, closeAt, now)
}

/**
 * 报名阶段四态 —— 布尔值不够用：活动已经 publish 成 REGISTRATION_OPEN，
 * 但报名窗口还没到点，页面上写「报名已关闭」是错的（用户会以为报完了）。
 */
export type RegistrationPhase = 'OPEN' | 'NOT_STARTED' | 'CLOSED' | 'OFF'

export function activityRegistrationPhase(
  status: unknown,
  openAt: unknown,
  closeAt: unknown,
  now = Date.now(),
): RegistrationPhase {
  if (String(status ?? '').trim() !== 'REGISTRATION_OPEN') return 'OFF'
  const open = openAt ? Date.parse(String(openAt)) : Number.NaN
  const close = closeAt ? Date.parse(String(closeAt)) : Number.NaN
  if (!Number.isNaN(open) && now < open) return 'NOT_STARTED'
  if (!Number.isNaN(close) && now > close) return 'CLOSED'
  return 'OPEN'
}

/** 日历月份键：后端 /calendar/month 只认 `YYYY-MM`，传 year+month 会 400/40001 */
export function monthKey(year: number, month: number): string {
  return `${year}-${pad(month)}`
}

/** 把 ISO 时间落到本地日历格子上用的日期键 */
export function dayKey(value: unknown): string {
  return formatDay(value)
}

/**
 * 版本号统一加前缀：后端存的 versionName 可能是 "2.0" 也可能是 "v2.0"，
 * 直接拼 v 会变成 vv2.0。这里先剥掉已有的 v/V 再加。
 */
export function withVersionPrefix(name: string | null | undefined): string {
  if (!name) return ''
  return `v${name.replace(/^v/i, '')}`
}
