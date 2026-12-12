/**
 * 活动后台接口（2026-12-12）—— 与 ActivityModule 的 /admin/* 一一对应。
 *
 * 契约要点：
 * - 列表/详情/报名名单要 staff（HELPER 也能看）；publish / offline / archive / delete 要 ADMIN；
 * - 状态机：DRAFT|NEEDS_CHANGES|REJECTED --submit(POST)--> PENDING_REVIEW
 *   --approve--> APPROVED --publish--> REGISTRATION_OPEN（注意 publish 直接进报名开放，
 *   之后再调 open-registration 会 409/49610）；
 * - 拒绝、要求修改只接受 PENDING_REVIEW；
 * - delete 要 confirmText = "DELETE_ACTIVITY_EVENT"，否则 403/42003；
 * - 所有写操作都带 idempotencyKey，重放返回原响应。
 */
import { get, patch, post } from '../client'
import type { PageResult } from '../../types/api'

export interface AdminActivity {
  activityId: string
  slug: string
  title: string
  summary?: string | null
  description?: string | null
  type?: string | null
  status: string
  visibility?: string | null
  registrationPolicy?: string | null
  startAt?: string | null
  endAt?: string | null
  registrationOpenAt?: string | null
  registrationCloseAt?: string | null
  capacity?: number | null
  waitlistCapacity?: number | null
  confirmedCount?: number | null
  waitlistedCount?: number | null
  locationText?: string | null
  createdAt?: string | null
  updatedAt?: string | null
  publishedAt?: string | null
}

export interface AdminActivityDetail {
  activity: AdminActivity
  registrationsTotal?: number
  rewardsTotal?: number
  contributionCandidatesTotal?: number
  result?: Record<string, unknown> | null
}

export interface AdminRegistration {
  registrationId: string
  activityId?: string
  userId?: string
  status: string
  displayName?: string | null
  minecraftId?: string | null
  waitlistRank?: number | null
  createdAt?: string | null
  updatedAt?: string | null
}

/** 幂等键：每个写操作独立生成，重试同一动作时才复用。 */
function idempotencyKey() {
  const cryptoObj = globalThis.crypto as Crypto | undefined
  return cryptoObj?.randomUUID?.() ?? `act-${Date.now()}-${Math.floor(Math.random() * 1e6)}`
}

function withKey(body: Record<string, unknown> = {}) {
  return { ...body, idempotencyKey: idempotencyKey() }
}

export const listAdminActivities = (params?: Record<string, string | number | undefined>) =>
  get<PageResult<AdminActivity>>('/api/v1/activity/admin/events', { params })

export const getAdminActivity = (activityId: string) =>
  get<AdminActivityDetail>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}`)

export const createAdminActivity = (body: Record<string, unknown>) =>
  post<AdminActivity>('/api/v1/activity/admin/events', withKey(body))

export const updateAdminActivity = (activityId: string, body: Record<string, unknown>) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}`, withKey(body))

export const submitAdminActivity = (activityId: string) =>
  post<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/submit`, withKey())

export const approveAdminActivity = (activityId: string) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/approve`, withKey())

export const rejectAdminActivity = (activityId: string, reason?: string) =>
  patch<AdminActivity>(
    `/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/reject`,
    withKey(reason ? { reason } : {}),
  )

export const requestChangesAdminActivity = (activityId: string, reason?: string) =>
  patch<AdminActivity>(
    `/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/request-changes`,
    withKey(reason ? { reason } : {}),
  )

export const publishAdminActivity = (activityId: string) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/publish`, withKey())

export const openRegistrationAdminActivity = (activityId: string) =>
  patch<AdminActivity>(
    `/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/open-registration`,
    withKey(),
  )

export const closeRegistrationAdminActivity = (activityId: string) =>
  patch<AdminActivity>(
    `/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/close-registration`,
    withKey(),
  )

export const startAdminActivity = (activityId: string) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/start`, withKey())

export const completeAdminActivity = (activityId: string) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/complete`, withKey())

export const offlineAdminActivity = (activityId: string) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/offline`, withKey())

export const archiveAdminActivity = (activityId: string) =>
  patch<AdminActivity>(`/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/archive`, withKey())

export const deleteAdminActivity = (activityId: string) =>
  patch<AdminActivity>(
    `/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/delete`,
    withKey({ confirmText: 'DELETE_ACTIVITY_EVENT' }),
  )

export const listAdminRegistrations = (
  activityId: string,
  params?: Record<string, string | number | undefined>,
) =>
  get<PageResult<AdminRegistration>>(
    `/api/v1/activity/admin/events/${encodeURIComponent(activityId)}/registrations`,
    { params },
  )

export const confirmAdminRegistration = (registrationId: string) =>
  patch<AdminRegistration>(
    `/api/v1/activity/admin/registrations/${encodeURIComponent(registrationId)}/confirm`,
    withKey(),
  )

export const rejectAdminRegistration = (registrationId: string) =>
  patch<AdminRegistration>(
    `/api/v1/activity/admin/registrations/${encodeURIComponent(registrationId)}/reject`,
    withKey(),
  )

export const checkInAdminRegistration = (registrationId: string) =>
  patch<AdminRegistration>(
    `/api/v1/activity/admin/registrations/${encodeURIComponent(registrationId)}/check-in`,
    withKey(),
  )

export const noShowAdminRegistration = (registrationId: string) =>
  patch<AdminRegistration>(
    `/api/v1/activity/admin/registrations/${encodeURIComponent(registrationId)}/no-show`,
    withKey(),
  )
