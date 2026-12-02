/**
 * 后台管理 API — admin 聚合 + 各业务模块后台接口
 * 供 pages/admin/ 引用
 */

import { get, post, put, patch } from '../client'
import type {
  AdminAuditLogPage,
  AdminContentPage,
  AdminModuleDetailView,
  AdminModuleListResponse,
  AdminOverviewView,
  AdminSettingsPatch,
  AdminSettingsView,
  AdminTodoPage,
  AdminTodoView,
  AdminUserPage,
  MetricsSummaryView,
} from '../../types/view-models'

// ── admin 聚合 ──
export const getAdminOverview = () => get<AdminOverviewView>('/api/v1/admin/overview')
export const getAdminModules = () => get<AdminModuleListResponse>('/api/v1/admin/modules')
/** 单模块详情：多返回 requiredRoles / targetApiBase / capabilities / health（含 storageMode、productionGaps）。 */
export const getAdminModule = (moduleKey: string) =>
  get<AdminModuleDetailView>(`/api/v1/admin/modules/${encodeURIComponent(moduleKey)}`)
export const getAdminTodos = (params?: Record<string, string | number | boolean | undefined>) =>
  get<AdminTodoPage>('/api/v1/admin/todos', { params })
export const getAdminTodo = (todoId: string) =>
  get<AdminTodoView>(`/api/v1/admin/todos/${encodeURIComponent(todoId)}`)
export const getAdminMetrics = () => get<MetricsSummaryView>('/api/v1/admin/metrics/summary')
export const getAdminAuditLogs = (params?: Record<string, string | number | boolean | undefined>) =>
  get<AdminAuditLogPage>('/api/v1/admin/audit-logs', { params })
export const getAdminSettings = () => get<AdminSettingsView>('/api/v1/admin/settings')
export const updateAdminSettings = (body: AdminSettingsPatch) =>
  patch<AdminSettingsView>('/api/v1/admin/settings', body)

// ── auth 后台 ──
export const getAdminUsers = (params?: Record<string, string | number | boolean | undefined>) => get<AdminUserPage>('/api/v1/auth/admin/users', { params })
export const getAdminUser = (userId: string) => get<unknown>(`/api/v1/auth/admin/users/${userId}`)
export const updateAdminUser = (userId: string, body: unknown) => patch<unknown>(`/api/v1/auth/admin/users/${userId}`, body)
export const updateUserRoles = (userId: string, body: unknown) => put<unknown>(`/api/v1/auth/admin/users/${userId}/roles`, body)
export const getAdminInvitations = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/auth/admin/invitations', { params })
export const createInvitation = (body: unknown) => post<unknown>('/api/v1/auth/admin/invitations', body)
export const disableInvitation = (invitationId: string) => patch<unknown>(`/api/v1/auth/admin/invitations/${invitationId}/disable`)

// ── content 后台 ──
export const getAdminContent = (params?: Record<string, string | number | boolean | undefined>) => get<AdminContentPage>('/api/v1/content/admin/items', { params })
export const createContent = (body: unknown) => post<unknown>('/api/v1/content/admin/items', body)
export const updateContent = (contentId: string, body: unknown) => patch<unknown>(`/api/v1/content/admin/items/${contentId}`, body)
export const publishContent = (contentId: string) => patch<unknown>(`/api/v1/content/admin/items/${contentId}/publish`)
export const offlineContent = (contentId: string) => patch<unknown>(`/api/v1/content/admin/items/${contentId}/offline`)
export const archiveContent = (contentId: string) => patch<unknown>(`/api/v1/content/admin/items/${contentId}/archive`)
export const deleteContent = (contentId: string) => patch<unknown>(`/api/v1/content/admin/items/${contentId}/delete`)

// ── community 后台 ──
export const getAdminBoards = () => get<unknown>('/api/v1/community/admin/boards')
export const createBoard = (body: unknown) => post<unknown>('/api/v1/community/admin/boards', body)
export const getAdminPosts = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/community/admin/posts', { params })
export const approvePost = (postId: string) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/approve`)
export const rejectPost = (postId: string) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/reject`)
export const offlinePost = (postId: string) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/offline`)
export const getAdminTickets = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/community/admin/tickets', { params })
export const getAdminTicket = (ticketId: string) => get<unknown>(`/api/v1/community/admin/tickets/${ticketId}`)
export const assignTicket = (ticketId: string, body: unknown) => patch<unknown>(`/api/v1/community/admin/tickets/${ticketId}/assign`, body)
export const replyTicket = (ticketId: string, body: unknown) => post<unknown>(`/api/v1/community/admin/tickets/${ticketId}/messages`, body)
export const getAdminReports = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/community/admin/reports', { params })

// ── whitelist 后台 ──
// 审核动作都要求请求体：后端从 body 里读 reason（审计）和 reviewComment / publicComment（用户可见）。
// 只发空 PATCH 会稳定回 400/40001，按钮看上去点了、实际什么都没发生。
export const getAdminWhitelistApplications = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/whitelist/admin/applications', { params })
export const getAdminWhitelistApplication = (applicationId: string) => get<unknown>(`/api/v1/whitelist/admin/applications/${applicationId}`)
export const approveWhitelist = (applicationId: string, body: unknown) => patch<unknown>(`/api/v1/whitelist/admin/applications/${applicationId}/approve`, body)
export const rejectWhitelist = (applicationId: string, body: unknown) => patch<unknown>(`/api/v1/whitelist/admin/applications/${applicationId}/reject`, body)
export const requestSupplementWhitelist = (applicationId: string, body: unknown) => patch<unknown>(`/api/v1/whitelist/admin/applications/${applicationId}/request-supplement`, body)
export const removeWhitelist = (applicationId: string, body: unknown) => patch<unknown>(`/api/v1/whitelist/admin/applications/${applicationId}/remove`, body)

/**
 * 管理员直接把玩家录进白名单（花蝉 2026-11-27 定）。
 * 不走邀请码、不需要考核，后端建完即 APPROVED 并同步建好成员档案。
 */
export const directEntryWhitelist = (body: unknown) => post<unknown>('/api/v1/whitelist/admin/applications/direct', body)

// ── attendance 后台 ──
export const getAdminAttendanceAccounts = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/attendance/admin/accounts', { params })
export const adjustAttendancePoints = (accountId: string, body: unknown) => post<unknown>(`/api/v1/attendance/admin/accounts/${accountId}/adjustments`, body)
export const getAdminRemovalCandidates = () => get<unknown>('/api/v1/attendance/admin/removal-candidates')
