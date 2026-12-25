/**
 * 后台展示用中文标签（2026-12-08）
 *
 * 花蝉报「除了邀请码界面，其他模块多少英文看不懂」。查下来有两类英文：
 *
 * 1. **后端枚举原值被前端直接渲染** —— 模块状态 `AVAILABLE`、存储模式
 *    `IN_MEMORY`、审计结果 `SUCCESS`、风险 `MEDIUM`、待处理状态 `READ_ONLY`、
 *    设置项 `valueType` `INTEGER` 等。这类是前端漏了映射层，本文件收口。
 *
 * 2. **后端 seed 里本来就是英文文案** —— 模块 `name`（Auth / Profile）、
 *    模块 `description`（"Auth management entry."）、设置项 `description`
 *    （"Dashboard refresh interval."）。这类前端只能按 key 覆盖成中文，
 *    治本要改后端 seed（见 PROJECT_MEMORY 2026-12-08 那条待办）。
 *
 * 一律「查不到就原样返回」，不猜、不留空 —— 新枚举出现时至少能看见原值，
 * 而不是显示成空白让人以为页面坏了。
 */

/** 模块 key → 中文名。覆盖 getAdminModules 当前返回的全部 21 项。 */
export const MODULE_KEY_LABELS: Record<string, string> = {
  AUTH: '账号认证',
  PROFILE: '个人档案',
  NOTIFICATION: '通知',
  CONTENT: '内容管理',
  SERVER_STATUS: '服务器状态',
  RESOURCE: '资源',
  ADMIN: '后台',
  ONBOARDING: '入服引导',
  EXAM: '考核',
  WHITELIST: '白名单',
  ATTENDANCE: '游玩记录',
  COMMUNITY: '社区',
  ACTIVITY: '活动',
  CALENDAR: '日历',
  CHANGELOG: '更新日志',
  CLOUDREVE_SYNC: '网盘同步',
  BACKUP_RECOVERY: '备份恢复',
  ALERTING: '告警',
  CROSS_PLATFORM_NOTIFICATION: '跨平台通知',
  MATERIAL: '素材',
  GUIDE: '指南',
  OPS_CONTROL: '运维控制',
  ONLINE_MAP: '在线地图',
  PLUGIN_INTEGRATION: '插件集成',
  OPS_IMAGE_MARKET: '镜像市场',
}

/** 模块健康状态。 */
export const MODULE_STATUS_LABELS: Record<string, string> = {
  AVAILABLE: '可用',
  DEGRADED: '降级',
  UNAVAILABLE: '不可用',
  ERROR: '异常',
  UNKNOWN: '未知',
}

/** 存储模式。IN_MEMORY 是后台要如实暴露的重要信息（重启即丢），别藏。 */
export const STORAGE_MODE_LABELS: Record<string, string> = {
  POSTGRESQL: '已落库',
  IN_MEMORY: '内存态',
  FILE: '文件',
  NONE: '无存储',
  UNKNOWN: '未知',
}

/** 审计结果。 */
export const AUDIT_RESULT_LABELS: Record<string, string> = {
  SUCCESS: '成功',
  FAILED: '失败',
  FAILURE: '失败',
  DENIED: '已拒绝',
  PENDING: '进行中',
}

/** 审计风险等级。颜色另由 RISK_TONE 负责，这里只给文案。 */
export const RISK_LEVEL_LABELS: Record<string, string> = {
  LOW: '低',
  MEDIUM: '中',
  HIGH: '高',
  CRITICAL: '严重',
}

/** 审计目标类型。2026-12-08 按接口实际值域铺满。 */
export const AUDIT_TARGET_LABELS: Record<string, string> = {
  ADMIN_SETTING: '后台设置',
  ACTIVITY: '活动',
  USER: '用户',
  POST: '帖子',
  COMMENT: '评论',
  REPORT: '举报',
  BOARD: '板块',
  GUIDE: '指南',
  RESOURCE: '资源',
  MATERIAL: '素材',
  CONTENT: '内容',
  EXAM: '考核',
  INVITATION: '邀请码',
  NOTIFICATION: '通知',
  MESSAGE: '通知消息',
  ALERT: '告警',
  GATEWAY_ROUTE: '网关路由',
  ATTENDANCE: '游玩记录',
  BACKUP_POLICY: '备份策略',
  CALENDAR_EVENT: '日程',
  CHANGELOG: '更新日志',
  SYNC_JOB: '同步任务',
  DELIVERY: '推送',
  ONBOARDING: '入服引导',
  MAP_PROVIDER: '地图服务',
  OPS_TASK: '运维任务',
  OPS_IMAGE: '镜像版本',
  PLUGIN_EVENT: '插件事件',
  MEMBER: '成员',
  OUTAGE: '故障',
  WHITELIST: '白名单',
}

/**
 * 审计动作码 → 中文。后端动作码是 `模块_对象_动词` 的英文串，共 26 种。
 * 没覆盖的原样展示（`title` 上有原码），宁可露英文也别翻错意思。
 */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  ADMIN_SETTINGS_UPDATED: '修改后台设置',
  ACTIVITY_RESULT_PUBLISHED: '发布活动结果',
  ALERT_ACKNOWLEDGED: '确认告警',
  GATEWAY_ROUTE_INDEXED: '建立网关路由索引',
  ATTENDANCE_ADJUSTED: '调整游玩记录',
  AUTH_INVITATION_CREATED: '创建邀请码',
  BACKUP_POLICY_INDEXED: '建立备份策略索引',
  CALENDAR_EVENT_PUBLISHED: '发布日程',
  CHANGELOG_PUBLISHED: '发布更新日志',
  CLOUDREVE_SYNC_JOB_INDEXED: '建立网盘同步任务索引',
  COMMUNITY_REPORT_REVIEWED: '复核社区举报',
  CONTENT_REVIEWED: '审核内容',
  CROSS_PLATFORM_DELIVERY_INDEXED: '建立跨平台推送索引',
  EXAM_REVIEWED: '复核考核',
  GUIDE_REVIEWED: '审核指南',
  MATERIAL_REVIEWED: '审核素材',
  NOTIFICATION_DELIVERY_FAILED: '通知投递失败',
  ONBOARDING_REVIEWED: '审核入服引导',
  MAP_PROVIDER_INDEXED: '建立地图服务索引',
  OPS_TASK_INDEXED: '建立运维任务索引',
  OPS_IMAGE_VERSION_REVIEWED: '复核镜像版本',
  PLUGIN_EVENT_INDEXED: '建立插件事件索引',
  PROFILE_MEMBER_ACTIVATED: '激活成员档案',
  RESOURCE_REVIEWED: '审核资源',
  SERVER_OUTAGE_CONFIRMED: '确认服务器故障',
  WHITELIST_REVIEWED: '审核白名单',
  // 存量里可能出现的其他码，先用最直白的译法兜住
  INVITATION_CREATED: '创建邀请码',
  INVITATION_DISABLED: '停用邀请码',
  USER_ROLE_CHANGED: '变更用户角色',
  POST_APPROVED: '通过帖子',
  POST_REJECTED: '驳回帖子',
  POST_OFFLINE: '下架帖子',
  COMMENT_APPROVED: '通过评论',
  COMMENT_REJECTED: '驳回评论',
  REPORT_RESOLVED: '处理举报',
  REPORT_DISMISSED: '驳回举报',
}

/** 角色四档（与 ROLE_RANK 同口径）。 */
export const ROLE_LABELS: Record<string, string> = {
  OWNER: '服主',
  ADMIN: '管理员',
  HELPER: '协助者',
  USER: '玩家',
}

/** 待办处理状态。后端当前全是 READ_ONLY（只读，不是「已读」）。 */
export const TODO_STATUS_LABELS: Record<string, string> = {
  READ_ONLY: '只读',
  OPEN: '待处理',
  PENDING: '待处理',
  IN_PROGRESS: '处理中',
  DONE: '已完成',
  RESOLVED: '已解决',
}

/** 待办分类。 */
export const TODO_TYPE_LABELS: Record<string, string> = {
  SECURITY: '安全',
  HEALTH: '健康度',
  REVIEW: '待审核',
  FOLLOW_UP: '跟进',
  CONTENT: '内容',
  DELIVERY: '投递',
}

/**
 * 待办来源类型 → 中文标题。后端 `title`/`summary` 是英文种子
 * （"Admin invitation risk" / "Inspect invitation security summary."），
 * 前端按 sourceType 覆盖成中文；没覆盖的仍用后端原文，不编。
 * 2026-12-08 按 `GET /admin/todos` 实际返回的 20 种 sourceType 铺满。
 */
export const TODO_SOURCE_LABELS: Record<string, { title: string; summary?: string }> = {
  AUTH_INVITATION_RISK: { title: '邀请码存在风险', summary: '检查邀请码发放与使用记录。' },
  ALERTING_OPEN_ALERT: { title: '有告警待确认', summary: '检查告警模块并确认处理。' },
  COMMUNITY_REPORT: { title: '社区举报待处理', summary: '在社区模块中处理这条举报。' },
  CONTENT_REVIEW: { title: '内容待审核', summary: '审核这条内容。' },
  EXAM_MANUAL_REVIEW: { title: '考核答卷待人工阅卷', summary: '在考核模块中复核这场考试。' },
  MATERIAL_REVIEW: { title: '素材待审核', summary: '审核这条素材。' },
  RESOURCE_REVIEW: { title: '资源待审核', summary: '审核这条资源。' },
  SERVER_OUTAGE: { title: '服务器异常待确认', summary: '检查服务器状态并确认故障。' },
  WHITELIST_REVIEW: { title: '白名单申请待审核', summary: '审核这条入服申请。' },
  ACTIVITY_RESULT_PENDING: { title: '活动结果待发布', summary: '发布这场活动的结果。' },
  ATTENDANCE_REMOVAL_CANDIDATE: { title: '有账号可能被清理', summary: '复核长时间未游玩的账号。' },
  BACKUP_RECOVERY_DRILL: { title: '备份恢复待演练', summary: '跑一次恢复演练确认备份可用。' },
  CONTENT_HOME_DRAFT: { title: '首页有草稿未发', summary: '检查首页内容的草稿。' },
  CROSS_PLATFORM_DELIVERY: { title: '跨平台推送待处理', summary: '检查跨平台通知投递。' },
  GUIDE_REVIEW: { title: '指南待审核', summary: '审核这篇指南。' },
  NOTIFICATION_FAILED: { title: '有通知投递失败', summary: '检查投递失败的记录并重试。' },
  ONBOARDING_REVIEW: { title: '入服引导待审核', summary: '审核这份入服引导内容。' },
  RESOURCE_DOWNLOAD_ENTRY: { title: '资源下载入口待确认', summary: '检查资源下载入口是否有效。' },
  CALENDAR_EVENT_PENDING: { title: '日程待确认', summary: '确认这条日程安排。' },
  CHANGELOG_RELEASE_PENDING: { title: '更新日志待发布', summary: '发布这条更新日志。' },
}

/** 后台设置项的作用域。 */
export const SETTINGS_SCOPE_LABELS: Record<string, string> = {
  DASHBOARD: '后台概览',
  NAVIGATION: '导航',
  AUTH: '账号认证',
  PROFILE: '个人档案',
  NOTIFICATION: '通知',
  CONTENT: '内容',
  SERVER_STATUS: '服务器状态',
  RESOURCE: '资源',
  ONBOARDING: '入服引导',
  EXAM: '考核',
  WHITELIST: '白名单',
  ATTENDANCE: '游玩记录',
  COMMUNITY: '社区',
  ACTIVITY: '活动',
  CALENDAR: '日历',
  ADMIN: '后台',
  SYSTEM: '系统',
}

/** 设置值类型。 */
export const VALUE_TYPE_LABELS: Record<string, string> = {
  BOOLEAN: '开关',
  INTEGER: '整数',
  STRING: '文本',
  JSON: 'JSON',
}

/**
 * 后台设置项 key → 中文说明。后端 `description` 是英文种子
 * （"Dashboard refresh interval."），两三项还好，逐条覆盖。
 * 新设置项没覆盖时仍显示后端原文。
 */
export const SETTING_DESC_LABELS: Record<string, string> = {
  'dashboard.refreshSeconds': '后台概览自动刷新的间隔（秒）。',
  'navigation.showPlaceholders': '是否在导航里显示还没实现的模块占位。',
}

/**
 * 后台概览指标 label → 中文。后端 `label` 是英文句子
 * （"Pending activity results" / "Open alerts"），共 21 个，
 * 前端按 metricKey 覆盖；没覆盖的显示后端原文。
 */
export const METRIC_LABELS: Record<string, string> = {
  'activity.pendingResults': '活动结果待发布',
  'admin.settingsTotal': '设置项总数',
  'alerting.openAlerts': '未确认告警',
  'attendance.removalCandidates': '可能被清理的账号',
  'auth.usersTotal': '用户总数',
  'backupRecovery.activePolicies': '生效的备份策略',
  'calendar.pendingEvents': '待确认日程',
  'changelog.pendingRelease': '待发布的更新日志',
  'cloudreveSync.providers': '网盘同步源',
  'community.openReports': '未处理举报',
  'content.pendingReview': '待审核内容',
  'crossPlatformNotification.pendingDeliveries': '待推送的跨平台消息',
  'exam.pendingManualReview': '待人工阅卷的考核',
  'guide.pendingReview': '待审核指南',
  'material.pendingReview': '待审核素材',
  'notification.failedDeliveries': '投递失败的通知',
  'onboarding.activeApplications': '进行中的入服申请',
  'profile.membersTotal': '成员总数',
  'resource.pendingReview': '待审核资源',
  'serverStatus.openOutages': '未恢复的故障',
  'whitelist.pendingReview': '待审核白名单',
}

/** 外部执行器状态 → 中文。未知值原样显示。 */
export const EXECUTOR_STATUS_LABELS: Record<string, string> = {
  EXTERNAL_EXECUTOR_NOT_CONNECTED: '外部执行器未连接',
  EXTERNAL_EXECUTOR_CONNECTED: '外部执行器已连接',
  CONNECTED: '已连接',
  NOT_CONNECTED: '未连接',
}

/** 邀请码类型。 */
export const INVITE_TYPE_LABELS: Record<string, string> = {
  OWNER: '服主',
  ADMIN: '管理员',
  PLAYER: '玩家',
}

/** 邀请码状态。 */
export const INVITE_STATUS_LABELS: Record<string, string> = {
  ACTIVE: '可用',
  AVAILABLE: '可用',
  EXHAUSTED: '已用尽',
  EXPIRED: '已过期',
  DISABLED: '已停用',
}

/** 通用兜底：查不到就原样返回，绝不返回空串。 */
export function labelOf(map: Record<string, string>, key?: string | null): string {
  if (!key) return '—'
  return map[key] ?? key
}
