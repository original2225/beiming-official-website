/**
 * 资源后台接口 —— 资源条目流转与版本管理。
 *
 * 契约要点：
 * - 新建资源：title / slug（`[a-z0-9/-]{3,120}`）/ type / visibility 必填，slug 冲突 `409/43611`；
 * - 审核三件套额外要 `reviewOpinion`（`400/40001`），流转动作一律要 `reason`；
 * - 新建版本：versionName + downloadEntry{provider, status, shareUrl|url} 必填；
 * - 归档/删除过的资源不能再加版本（`409/43610`）。
 */
import { get, patch, post } from '../client'
import type { PageResult } from '../../types/api'

export interface AdminResource {
  resourceId: string
  slug: string
  title: string
  summary?: string | null
  description?: string | null
  status: string
  type?: string | null
  visibility?: string | null
  categoryId?: string | null
  category?: { categoryId?: string; name?: string } | null
  reviewOpinion?: string | null
  updatedAt?: string | null
}

export interface AdminResourceVersion {
  versionId: string
  versionName: string
  title?: string | null
  changelog?: string | null
  fileSizeBytes?: number | null
  /** 后端真实字段是 status：'ENABLED' / 'DISABLED'；enabled 是旧假设，别再用 */
  status?: string
  enabled?: boolean
  releasedAt?: string | null
  downloadEntry?: {
    provider?: string
    status?: string
    shareUrl?: string | null
    url?: string | null
    /** DRIVE_MOUNT（2026-12-26）：入口指向哪个盘位的哪个文件 */
    driveMountId?: string | null
    driveMountPath?: string | null
  } | null
}

export async function getAdminResource(resourceId: string) {
  return get<AdminResource>(`/api/v1/resources/admin/items/${encodeURIComponent(resourceId)}`)
}

export async function listAdminResources(params?: Record<string, string | number | undefined>) {
  return get<PageResult<AdminResource>>('/api/v1/resources/admin/items', { params })
}

/** 新建资源：ADMIN/OWNER；title/slug/type/visibility 必填，reason 必填；slug 冲突 409/43611 */
export async function createResource(payload: {
  title: string
  slug: string
  type: string
  visibility: string
  summary?: string
  description?: string
  categoryId?: string
  reason: string
}) {
  return post<AdminResource>('/api/v1/resources/admin/items', {
    ...payload,
    idempotencyKey: `res-${payload.slug}-${Date.now()}`,
  })
}

/**
 * 改资源条目的部分字段（2026-12-26 加入）。
 *
 * 用途：资源库里把一条资源拖到左栏某个分类上，等于改它的 `type`。
 * 后端 `PATCH /admin/items/{resourceId}` 本来就有，之前前端只接了状态流转
 * （publish/offline/...），没有一个能改普通字段的入口。
 *
 * `reason` 必填是后端审计要求，不能省；`idempotencyKey` 带上字段内容，
 * 同一个改动重复拖动不会写两次审计。
 */
export async function patchResource(
  resourceId: string,
  payload: { type?: string; categoryId?: string; title?: string; summary?: string; visibility?: string; reason: string },
) {
  return patch<AdminResource>(`/api/v1/resources/admin/items/${encodeURIComponent(resourceId)}`, {
    ...payload,
    idempotencyKey: `res-patch-${resourceId}-${Object.keys(payload).sort().join('-')}-${Object.values(payload).join('-')}`,
  })
}

export type ResourceTransition =
  | 'submit-review'
  | 'approve'
  | 'reject'
  | 'request-changes'
  | 'publish'
  | 'offline'
  | 'archive'

export async function transitionResource(
  resourceId: string,
  action: ResourceTransition,
  payload: { reason: string; reviewOpinion?: string; publicComment?: string },
) {
  return patch<AdminResource>(`/api/v1/resources/admin/items/${resourceId}/${action}`, {
    reason: payload.reason,
    ...(payload.reviewOpinion ? { reviewOpinion: payload.reviewOpinion } : {}),
    ...(payload.publicComment ? { publicComment: payload.publicComment } : {}),
    idempotencyKey: `${action}-${resourceId}-${Date.now()}`,
  })
}

export async function listResourceVersions(resourceId: string) {
  const data = await get<{ items?: AdminResourceVersion[] }>(
    `/api/v1/resources/admin/items/${resourceId}/versions`,
  )
  return data.items ?? []
}

export async function createResourceVersion(
  resourceId: string,
  payload: {
    versionName: string
    provider: string
    status: string
    /** EXTERNAL_URL / CLOUDREVE_SHARE 用；DRIVE_MOUNT 时不传 */
    url?: string
    /** DRIVE_MOUNT（2026-12-26 加）：盘位 id，如 onedrive */
    driveMountId?: string
    /** DRIVE_MOUNT：相对盘位根的路径，如 资源包/整合包 1.2.zip */
    driveMountPath?: string
    changelog?: string
    reason: string
  },
) {
  // DRIVE_MOUNT 入口没有 url，改传 driveMountId + driveMountPath；
  // 后端按 provider 分支校验（docs/api-reference.md「DRIVE_MOUNT provider」段）。
  const entry =
    payload.provider === 'DRIVE_MOUNT'
      ? {
          provider: payload.provider,
          status: payload.status,
          driveMountId: payload.driveMountId,
          driveMountPath: payload.driveMountPath,
        }
      : {
          provider: payload.provider,
          status: payload.status,
          url: payload.url,
        }
  return post<AdminResourceVersion>(`/api/v1/resources/admin/items/${resourceId}/versions`, {
    versionName: payload.versionName,
    downloadEntry: entry,
    ...(payload.changelog ? { changelog: payload.changelog } : {}),
    reason: payload.reason,
    idempotencyKey: `ver-${resourceId}-${payload.versionName}-${Date.now()}`,
  })
}

export async function setResourceVersionEnabled(
  resourceId: string,
  versionId: string,
  enabled: boolean,
  reason: string,
) {
  return patch<AdminResourceVersion>(
    `/api/v1/resources/admin/items/${resourceId}/versions/${versionId}/${enabled ? 'enable' : 'disable'}`,
    { reason, idempotencyKey: `${enabled ? 'enable' : 'disable'}-${versionId}-${Date.now()}` },
  )
}
