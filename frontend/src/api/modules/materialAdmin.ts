/**
 * 素材后台接口 —— 审核、精选、下线、归档。
 *
 * 必填字段是踩出来的：审核三件套都要 `reason`（审计）与 `reviewOpinion`（1~1000 字，
 * 作者可见），`request-changes` 还额外要 `publicComment`；缺了都是 `400/40001`。
 * 精选只对 `APPROVED` 且 `license.allowHomepageFeature === true` 的素材开放（`400/43713`）。
 */
import { get, patch } from '../client'
import type { PageResult } from '../../types/api'

export interface AdminMaterial {
  materialId: string
  slug: string
  title: string
  summary?: string | null
  status: string
  kind?: string | null
  visibility?: string | null
  categoryId?: string | null
  category?: { categoryId?: string; name?: string } | null
  updatedAt?: string | null
  assets?: Array<{ assetId?: string; displayName?: string | null }>
}

export async function listAdminMaterials(params?: Record<string, string | number | undefined>) {
  return get<PageResult<AdminMaterial>>('/api/v1/materials/admin/items', { params })
}

export type MaterialReviewAction = 'approve' | 'reject' | 'request-changes'

export async function reviewMaterial(
  materialId: string,
  action: MaterialReviewAction,
  payload: { reason: string; reviewOpinion: string; publicComment?: string },
) {
  return patch<AdminMaterial>(`/api/v1/materials/admin/items/${materialId}/${action}`, {
    reason: payload.reason,
    reviewOpinion: payload.reviewOpinion,
    ...(payload.publicComment ? { publicComment: payload.publicComment } : {}),
    idempotencyKey: `${action}-${materialId}-${Date.now()}`,
  })
}

/** 精选 / 取消精选。前置状态 `APPROVED`（取消时 `FEATURED`）。 */
export async function setMaterialFeatured(materialId: string, featured: boolean, reason: string) {
  return patch<AdminMaterial>(
    `/api/v1/materials/admin/items/${materialId}/${featured ? 'feature' : 'unfeature'}`,
    { reason, idempotencyKey: `feature-${materialId}-${Date.now()}` },
  )
}

export async function offlineMaterial(materialId: string, reason: string) {
  return patch<AdminMaterial>(`/api/v1/materials/admin/items/${materialId}/offline`, {
    reason,
    idempotencyKey: `offline-${materialId}-${Date.now()}`,
  })
}

export async function archiveMaterial(materialId: string, reason: string) {
  return patch<AdminMaterial>(`/api/v1/materials/admin/items/${materialId}/archive`, {
    reason,
    idempotencyKey: `archive-${materialId}-${Date.now()}`,
  })
}
