/**
 * 成员档案后台 API（2026-12-12）
 *
 * 与 docs/api-reference.md「profile 模块」的 /admin/members/* 一一对应。
 * 之前这些接口在后台没有任何前端封装，里程碑和作品快照只能手工调接口。
 *
 * 约定：所有写操作都必须带 reason（1~200 字，进审计）；里程碑/作品是整组替换，
 * 提交时必须把完整数组带上（不是增量）。
 */
import { get, patch, post, put } from '../client'

export interface MemberMilestoneInput {
  id?: string
  type: string
  title: string
  description?: string | null
  happenedAt?: string | null
  publicVisible: boolean
  sortOrder: number
}

export interface MemberWorkInput {
  id?: string
  type: string
  title: string
  summary?: string | null
  coverUrl?: string | null
  sourceModule?: string | null
  sourceId?: string | null
  publicVisible: boolean
  sortOrder: number
}

export interface MemberGroupView {
  id: string
  name: string
  description?: string | null
  color?: string | null
  sortOrder?: number
  archived?: boolean
  memberCount?: number
}

export const getAdminMember = (memberId: string) =>
  get<Record<string, unknown>>(`/api/v1/profile/admin/members/${encodeURIComponent(memberId)}`)

export const updateAdminMember = (memberId: string, body: Record<string, unknown>) =>
  patch<Record<string, unknown>>(`/api/v1/profile/admin/members/${encodeURIComponent(memberId)}`, body)

export const updateAdminMemberStatus = (memberId: string, body: Record<string, unknown>) =>
  patch<Record<string, unknown>>(`/api/v1/profile/admin/members/${encodeURIComponent(memberId)}/status`, body)

export const replaceMemberMilestones = (memberId: string, items: MemberMilestoneInput[], reason: string) =>
  put<Record<string, unknown>>(`/api/v1/profile/admin/members/${encodeURIComponent(memberId)}/milestones`, {
    items,
    reason,
  })

export const replaceMemberWorks = (memberId: string, items: MemberWorkInput[], reason: string) =>
  put<Record<string, unknown>>(`/api/v1/profile/admin/members/${encodeURIComponent(memberId)}/work-snapshots`, {
    items,
    reason,
  })

export const getMemberAuditLogs = (memberId: string) =>
  get<Record<string, unknown>>(`/api/v1/profile/admin/members/${encodeURIComponent(memberId)}/audit-logs`)

export const getAdminMemberGroups = () => get<{ items: MemberGroupView[] }>('/api/v1/profile/admin/groups')

export const createMemberGroup = (body: Record<string, unknown>) =>
  post<MemberGroupView>('/api/v1/profile/admin/groups', body)

export const updateMemberGroup = (groupId: string, body: Record<string, unknown>) =>
  patch<MemberGroupView>(`/api/v1/profile/admin/groups/${encodeURIComponent(groupId)}`, body)

export const archiveMemberGroup = (groupId: string, body: Record<string, unknown>) =>
  patch<MemberGroupView>(`/api/v1/profile/admin/groups/${encodeURIComponent(groupId)}/archive`, body)
