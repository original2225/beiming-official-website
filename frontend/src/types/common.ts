/**
 * 通用类型 — 角色、能力点、风险等级、状态、审计摘要、当前用户
 * 供 store/、hooks/usePermissions.ts、后台页面、审计组件引用
 */

/** 基础角色，前端用于隐藏入口和路由守卫，最终权限以后端返回为准 */
export type Role = 'OWNER' | 'ADMIN' | 'HELPER' | 'USER'

/** 运维能力点，进入运维控制台和操作节点/容器/文件/终端时校验 */
export type OpsCapability =
  | 'NODE_READ'
  | 'NODE_WRITE'
  | 'CONTAINER_OPERATE'
  | 'VM_OPERATE'
  | 'FILE_MANAGE'
  | 'TERMINAL_ACCESS'
  | 'HIGH_RISK_APPROVE'

/** 操作风险等级，后台/运维页在确认弹窗和按钮样式上使用 */
export type RiskLevel = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'

/** 通用内容状态，content/resource/material/guide/community 共用 */
export type Status = 'DRAFT' | 'ACTIVE' | 'PUBLISHED' | 'OFFLINE' | 'ARCHIVED' | 'DELETED'

/** 审计时间字段，后台详情页和审计组件展示用 */
export interface AuditSummary {
  createdAt: string
  updatedAt: string
  createdBy?: string
  updatedBy?: string
}

/** 当前登录用户摘要，登录成功后写入 authStore */
export interface CurrentUser {
  userId: string
  /** 对外展示 ID：干支年 + 4 位序号（丙午-0001）。账号卡展示它，userId 只做内部引用。 */
  publicId?: string | null
  /** 注册时间（ISO）。考核页的「注册记录」直接读它。 */
  createdAt?: string
  username: string
  /**
   * 显示名（中文昵称）。与 username 不同：username 同时是登录名和 MC 昵称，
   * 只有 `[A-Za-z0-9_]`；displayName 是站内展示用的名字，可以是中文。
   */
  displayName?: string
  role: Role
  permissions: OpsCapability[]
  minecraftUuid?: string
  minecraftName?: string
  /**
   * 联系方式。qqVerified 恒为 false（腾讯没开放 QQ 号验证接口）；
   * emailVerified 自 2026-12-01 起是真实状态：SMTP 发码 → 校验通过才为 true。
   */
  qqNumber?: string | null
  qqVerified?: boolean
  email?: string | null
  emailVerified?: boolean
}
