/**
 * 后台管理 API — admin 聚合 + 各业务模块后台接口
 * 供 pages/admin/ 引用
 */

import { get, post, put, patch } from '../client'
import type {
  AdminAuditLogPage,
  AdminContentPage,
  AdminNotificationPage,
  AdminModuleDetailView,
  AdminModuleListResponse,
  AdminOverviewView,
  AdminSettingsPatch,
  AdminSettingsView,
  AdminTodoPage,
  AdminTodoView,
  AdminUserPage,
  CommunityAdminPostView,
  CommunityReportPage,
  CommunityReportView,
  InvitationUsageView,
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
/**
 * 通知投递流水（看「发出去了没有」，不是「我收到的消息」）。
 *
 * <p>后端路径在 notification 模块下，不在 `/admin` 聚合里 —— 按模块边界走原路径，
 * 别为了统一前缀去拼一条后端没有的路由。
 */
export const getAdminNotifications = (params?: Record<string, string | number | boolean | undefined>) =>
  get<AdminNotificationPage>('/api/v1/notifications/admin/messages', { params })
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
// 停用接口从 body 读 reason 写审计；只发空 PATCH 会回 400/40001，看起来点了、实际没停用。
export const disableInvitation = (invitationId: string, body: unknown) => patch<unknown>(`/api/v1/auth/admin/invitations/${invitationId}/disable`, body)
/** 某张邀请码的使用记录。后端只回 publicId / registeredAt / status，没有用户名或邮箱。 */
export const getInvitationUsageRecords = (invitationId: string, params?: Record<string, string | number | boolean | undefined>) =>
  get<{ items: InvitationUsageView[]; page: number; pageSize: number; total: number }>(
    `/api/v1/auth/admin/invitations/${invitationId}/usage-records`,
    { params },
  )

// ── content 后台 ──
export const getAdminContent = (params?: Record<string, string | number | boolean | undefined>) => get<AdminContentPage>('/api/v1/content/admin/items', { params })
export const createContent = (body: unknown) => post<unknown>('/api/v1/content/admin/items', body)
export const updateContent = (contentId: string, body: unknown) => patch<unknown>(`/api/v1/content/admin/items/${contentId}`, body)
// 2026-12-03 删除 publishContent / offlineContent / archiveContent / deleteContent：
// 它们发的是**不带 body** 的 PATCH，而后端每条状态流转都先 requireReason(body)，
// 点下去只会 400/40001 —— 属于「看着成功、实际报错」的函数，比没有更糟。
// 内容后台的真实调用在 api/modules/adminContent.ts，那里按后端契约逐个写了
// reason / reviewOpinion，别再照这四个的签名补回去。

// ── community 后台 ──
export const getAdminBoards = () => get<unknown>('/api/v1/community/admin/boards')
export const createBoard = (body: unknown) => post<unknown>('/api/v1/community/admin/boards', body)
export const getAdminPosts = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/community/admin/posts', { params })
export const getAdminPost = (postId: string) => get<CommunityAdminPostView>(`/api/v1/community/admin/posts/${encodeURIComponent(postId)}`)
/**
 * 审核三连（通过 / 驳回 / 要求修改）。后端 `reviewPost` 的硬性要求：
 * `reason`（≤500）+ `reviewComment`（1~1000）都必填，且帖子必须处于
 * `PENDING_REVIEW` 或 `NEEDS_CHANGES`，否则 `409/49011`。
 * 原来这两个函数不带 body，调了只会拿回 `400/40001`。
 */
export const approvePost = (postId: string, body: unknown) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/approve`, body)
export const rejectPost = (postId: string, body: unknown) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/reject`, body)
export const requestPostChanges = (postId: string, body: unknown) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/request-changes`, body)
// 下线必须带 reason + publicReason：后端 validateReason / validateRequiredString 都会拒空，
// 只发空 PATCH 看着点了、实际 400/40001。
export const offlinePost = (postId: string, body?: unknown) => patch<unknown>(`/api/v1/community/admin/posts/${postId}/offline`, body)
/** 置顶 / 取消置顶 / 删除：后端只放 ADMIN、OWNER，且三条都要求 reason（进审计）。 */
export const pinPost = (postId: string, body: unknown) =>
  post<unknown>(`/api/v1/community/admin/posts/${postId}/pin`, body)
export const unpinPost = (postId: string, body: unknown) =>
  post<unknown>(`/api/v1/community/admin/posts/${postId}/unpin`, body)
/**
 * 删帖后端要二次确认：body 里必须带 `confirmText: 'DELETE_COMMUNITY_POST'`，
 * 少了直接 `403/42003 missing confirmation`。在这里统一补，免得每个调用方各记一遍。
 */
export const deleteAdminPost = (postId: string, body: Record<string, unknown>) =>
  patch<unknown>(`/api/v1/community/admin/posts/${postId}/delete`, {
    ...body,
    confirmText: 'DELETE_COMMUNITY_POST',
  })
export const offlineComment = (commentId: string, body?: unknown) => patch<unknown>(`/api/v1/community/admin/comments/${commentId}/offline`, body)
/** 评论待审队列：机器初筛判「可疑」的才进来，正常内容不会出现在这里。 */
export const getAdminComments = (params?: Record<string, string | number | boolean | undefined>) =>
  get<{ items?: unknown[]; total?: number }>('/api/v1/community/admin/comments', { params })
export const approveComment = (commentId: string, body: unknown) =>
  patch<unknown>(`/api/v1/community/admin/comments/${commentId}/approve`, body)
export const rejectComment = (commentId: string, body: unknown) =>
  patch<unknown>(`/api/v1/community/admin/comments/${commentId}/reject`, body)
export const getAdminTickets = (params?: Record<string, string | number | boolean | undefined>) => get<unknown>('/api/v1/community/admin/tickets', { params })
export const getAdminTicket = (ticketId: string) => get<unknown>(`/api/v1/community/admin/tickets/${ticketId}`)
export const assignTicket = (ticketId: string, body: unknown) => patch<unknown>(`/api/v1/community/admin/tickets/${ticketId}/assign`, body)
export const replyTicket = (ticketId: string, body: unknown) => post<unknown>(`/api/v1/community/admin/tickets/${ticketId}/messages`, body)

// 举报处理：三条写接口都要求 reason（审计用）；assign 额外认 assigneeUserId，
// finishReport（resolve / dismiss）要求 resolution 1~1000 字，缺了直接 400/40001。
// 状态只允许 OPEN / UNDER_REVIEW，否则 409/49014 —— 页面必须把这个码翻成「已被别人处理」。
export const getAdminReports = (params?: Record<string, string | number | boolean | undefined>) =>
  get<CommunityReportPage>('/api/v1/community/admin/reports', { params })
/** 审核轨迹的一条：谁、什么时候、对哪个对象做了什么处置。 */
export interface ModerationAuditView {
  auditId: string
  requestId?: string | null
  actorUserId?: string | null
  actorRole?: string | null
  targetType: string
  targetId: string
  action: string
  riskLevel?: string | null
  reason?: string | null
  /** jsonb 原样文本，取标题用；后端不解析，避免为展示字符串去理解各模块快照。 */
  afterState?: string | null
  result: string
  createdAt: string
}

export interface ModerationAuditPage {
  items: ModerationAuditView[]
  total: number
  page: number
  pageSize: number
  hasMore: boolean
}

/**
 * 审核轨迹（跨重启）。
 *
 * <p>和 /community/admin/audit-logs 的区别：那个读后端内存，重启即空，
 * 只能看「本次运行内」调过什么。这里读库，回答的是「上周谁把这篇下线了」。
 */
export const getModerationHistory = (params?: Record<string, string | number | boolean | undefined>) =>
  get<ModerationAuditPage>('/api/v1/community/admin/moderation-history', { params })

export const getAdminReport = (reportId: string) =>
  get<CommunityReportView>(`/api/v1/community/admin/reports/${encodeURIComponent(reportId)}`)
export const assignCommunityReport = (reportId: string, body: unknown) =>
  patch<CommunityReportView>(`/api/v1/community/admin/reports/${reportId}/assign`, body)
export const resolveCommunityReport = (reportId: string, body: unknown) =>
  patch<CommunityReportView>(`/api/v1/community/admin/reports/${reportId}/resolve`, body)
export const dismissCommunityReport = (reportId: string, body: unknown) =>
  patch<CommunityReportView>(`/api/v1/community/admin/reports/${reportId}/dismiss`, body)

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
