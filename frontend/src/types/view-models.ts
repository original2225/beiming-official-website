import type { PageResult } from './api'
import type { Status, Role } from './common'

export interface ExamSessionView {
  sessionId: string
  title?: string
  direction?: string
  status?: Status
  createdAt: string
  /** 阅卷人视图才有：考生昵称快照 */
  displayNameSnapshot?: string
  result?: string
  submittedAt?: string
}

export interface AttendanceAccountView {
  totalPoints?: number
  points?: number
  monthlyPoints?: number
  activityLevel?: string
}

export interface RankingView {
  rank?: number
  position?: number
}

export interface OnboardingProgressView {
  currentStep?: string
  status?: string
}

export interface NextActionView {
  description?: string
  action?: string
}

export interface ProfileView {
  memberId?: string
  displayName?: string
  /** 站内地址 /api/v1/profile/avatars/<文件名>；未设置时为 null */
  avatarUrl?: string | null
  bio?: string | null
  groupName?: string
  milestones?: unknown[]
}

export interface WhitelistApplicationView {
  applicationId: string
  status?: Status
  createdAt: string
  /** 管理员视图才有的字段：申请人与审批人快照、审批时间 */
  displayNameSnapshot?: string
  minecraftBindingSnapshot?: { minecraftId?: string } | null
  reviewerUserId?: string | null
  reviewerDisplayNameSnapshot?: string | null
  submittedAt?: string | null
  reviewedAt?: string | null
  approvedAt?: string | null
}

export interface AdminTodoView {
  todoId: string
  title: string
  /** 后端给的是 todo 分类（SECURITY / HEALTH / REVIEW / FOLLOW_UP），不是内容状态枚举 */
  type?: string
  /** 后端给的是处理状态（当前全是 READ_ONLY），同样不是内容状态枚举 */
  status?: string
  severity?: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW' | string
  sourceModule?: string
  sourceType?: string
  sourceId?: string
  summary?: string
  /** 后端建议的跳转地址，可能是前端并不存在的路由（如 /admin/alerting），用前要判可达 */
  targetRoute?: string
  targetApi?: string
  readOnly?: boolean
  updatedAt?: string
  createdAt: string
}

export interface AdminContentView {
  contentId: string
  title: string
  status?: Status
  category?: string
  updatedAt?: string
  createdAt: string
}

export interface AdminUserView {
  /** 后端 userSummary 返的是 id；前端原先按 userId 读，取到的永远是 undefined */
  id: string
  username: string
  displayName?: string
  /** 后端返的是 roles 数组（一个账号可能挂多个角色），不是单个 role */
  roles?: Role[]
  status?: Status
  createdAt?: string
  lastLoginAt?: string
}

/** 后台指标单项（`GET /admin/metrics/summary` 的 `items[]`）。 */
export interface AdminMetricView {
  metricKey: string
  label: string
  sourceModule?: string
  /** null = 源模块降级、当前聚合值不可用；不能当 0 展示。 */
  value: number | null
  unit?: string
  trend?: unknown
  targetRoute?: string
  degraded?: boolean
  updatedAt?: string
}

/** `GET /admin/metrics/summary` 的完整响应体。 */
export interface MetricsSummaryView {
  items: AdminMetricView[]
}

/** 后台模块索引单项（`GET /admin/overview` 的 `modules[]`）。 */
export interface AdminModuleSummary {
  moduleKey: string
  name: string
  description?: string
  status: string
  implemented?: boolean
  enabled?: boolean
  badgeCount?: number
  frontendRoute?: string
}

/** 模块能力项：后台「这个模块能干什么」的最小单元。readOnly 为 true 时前端只能展示，不能当按钮用。 */
export interface AdminModuleCapability {
  key: string
  type?: string
  label?: string
  targetRoute?: string
  targetApi?: string
  requiredRoles?: string[]
  requiredPermissions?: string[]
  riskLevel?: string
  available?: boolean
  readOnly?: boolean
}

/**
 * 模块健康快照。
 *
 * 这里的 `storageMode` / `productionGaps` / `degraded` 后端是老实给的，页面必须原样显示 ——
 * 藏起来会让「后台一切正常」变成一句假话。
 */
export interface AdminModuleHealth {
  port?: number
  status?: string
  service?: string
  authMode?: string
  degraded?: boolean
  latencyMs?: number
  storageMode?: string
  degradeReason?: string | null
  lastCheckedAt?: string
  productionGaps?: string[]
}

export interface AdminModuleDetailView extends AdminModuleSummary {
  requiredRoles?: string[]
  requiredPermissions?: string[]
  targetApiBase?: string
  sortOrder?: number
  capabilities?: AdminModuleCapability[]
  health?: AdminModuleHealth
  updatedAt?: string
}

/** `GET /admin/settings` 的单个设置项。`valueType` 决定输入控件（INTEGER / BOOLEAN / STRING）。 */
export interface AdminSettingView {
  key: string
  scope?: string
  valueType?: string
  value?: unknown
  description?: string
  sensitive?: boolean
  highImpact?: boolean
  updatedBy?: string
  updatedAt?: string
}

/**
 * 后台布局。`hiddenModules` 里出现 `AUTH` 或 `ADMIN` 会被判为高影响，
 * 只有 `OWNER` 能提交 —— `ADMIN` 提交会拿到 `403/42001`，页面必须把这个说清楚。
 */
export interface AdminLayoutView {
  dashboardCards?: string[]
  navigationModuleOrder?: string[]
  hiddenModules?: string[]
  quickActions?: Array<{ key: string; targetRoute?: string }>
}

export interface AdminSettingsView {
  items: AdminSettingView[]
  layout?: AdminLayoutView
  modules?: AdminModuleSummary[]
}

/** `PATCH /admin/settings` 的请求体：`reason` 与 `idempotencyKey` 都必填。 */
export interface AdminSettingsPatch {
  reason: string
  idempotencyKey: string
  items?: Array<{ key: string; value: unknown }>
  layout?: Partial<AdminLayoutView>
}

/** `GET /admin/audit-logs` 的单条审计。`result` 是 SUCCESS / FAILED，`riskLevel` 是 LOW…CRITICAL。 */
export interface AdminAuditLogView {
  id: string
  sourceModule?: string
  sourceAuditId?: string
  requestId?: string
  actorUserId?: string
  actorDisplayName?: string
  actorRole?: string
  targetType?: string
  targetId?: string
  action?: string
  riskLevel?: string
  result?: string
  reasonSummary?: string
  failureReason?: string | null
  targetRoute?: string
  indexedAt?: string
  createdAt?: string
}

export type AdminAuditLogPage = PageResult<AdminAuditLogView>

/** `GET /admin/modules` 只返回 `{ items }`，没有 page/total —— 别当成分页接口补空字段。 */
export interface AdminModuleListResponse {
  items: AdminModuleSummary[]
}

/** `GET /admin/overview` 响应（docs/api-reference.md「admin 模块接口」）。 */
export interface AdminOverviewView {
  modules?: AdminModuleSummary[]
  todoSummary?: { total?: number; critical?: number; high?: number; recent?: unknown[] }
  metrics?: AdminMetricView[]
  recentAudits?: unknown[]
  degradedModules?: unknown[]
  notImplementedModules?: unknown[]
  externalExecutorStatus?: string
  platformDependencies?: unknown[]
  generatedAt?: string
}

export interface BoardView {
  boardId: string
  name: string
  description?: string
  postCount?: number
}

export interface BoardDetailView {
  name?: string
}

export interface PostDetailView {
  title: string
  authorName: string
  createdAt: string
  body?: string
  content?: string
}

export interface CommentView {
  commentId: string
  authorName: string
  createdAt: string
  body: string
}

export interface ActivityDetailView {
  title: string
  status: Status
  startTime: string
  endTime: string
  registrationOpen: boolean
  description?: string
}

export interface ContentDetailView {
  title: string
  publishedAt?: string
  body?: string
  content?: string
}

export interface GuideDetailView {
  title: string
  updatedAt: string
  body?: string
  content?: string
}

export interface ResourceDetailView {
  title: string
  category: string
  version: string
  description?: string
  downloadUrl?: string
}

export type ExamSessionPage = PageResult<ExamSessionView>
export type WhitelistApplicationPage = PageResult<WhitelistApplicationView>
export type AdminTodoPage = PageResult<AdminTodoView>
export type AdminContentPage = PageResult<AdminContentView>
export type AdminUserPage = PageResult<AdminUserView>
