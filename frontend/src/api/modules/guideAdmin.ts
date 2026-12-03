/**
 * 指南后台接口 —— 编辑文章、看版本、撤回、处理用户提的修正建议。
 *
 * 后端每个写操作都要求 `reason`（审计用，1~200 字），撤回还额外受 7 天窗口限制
 * （超过 7 天的版本回 `409/43916`）。页面必须先把这两条拦在表单里，
 * 别让人点了按钮才看到英文错误码。
 */

import { get, patch, post } from '../client'
import * as ep from '../endpoints'
import type { PageResult } from '../../types/api'

/** 后台文章视图，字段与 `adminView()` 对应。 */
export interface AdminGuideArticle {
  guideId: string
  slug: string
  title: string
  summary?: string | null
  body?: string | null
  status: string
  visibility: string
  type: string
  categoryId?: string | null
  category?: { categoryId: string; name: string } | null
  tags?: string[]
  audience?: string[]
  currentVersion: number
  publishedAt?: string | null
  updatedAt?: string | null
  verifiedAt?: string | null
  expiresAt?: string | null
  createdBy?: string | null
  updatedBy?: string | null
}

export interface GuideVersionItem {
  version: number
  sourceAction: string
  createdAt: string
  createdBy: string
  reason?: string | null
  restoredFromVersion?: number | null
}

export interface GuideFeedbackItem {
  feedbackId: string
  guideId: string
  guideVersion: number
  type: string
  status: string
  message?: string | null
  anchor?: string | null
  actorUserId: string
  actorDisplayNameSnapshot?: string | null
  resolvedBy?: string | null
  resolutionNote?: string | null
  createdAt: string
  resolvedAt?: string | null
}

export async function listAdminGuides(params?: Record<string, string | number | undefined>) {
  return get<PageResult<AdminGuideArticle>>(ep.guide.adminArticles(), { params })
}

export async function getAdminGuide(guideId: string) {
  return get<AdminGuideArticle>(ep.guide.adminArticle(guideId))
}

/** 保存正文改动。`reason` 是审计必填项。 */
export async function patchAdminGuide(guideId: string, payload: {
  title?: string
  summary?: string
  body?: string
  reason: string
  idempotencyKey?: string
}) {
  return patch<AdminGuideArticle>(ep.guide.adminArticle(guideId), payload)
}

export async function listGuideVersions(guideId: string) {
  return get<{ items?: GuideVersionItem[] }>(ep.guide.adminVersions(guideId))
}

/** 撤回到某个历史版本。超过 7 天的版本后端会拒绝。 */
export async function restoreGuideVersion(guideId: string, version: number, reason: string) {
  return patch<AdminGuideArticle>(ep.guide.adminRestore(guideId, version), {
    reason,
    idempotencyKey: `restore-${guideId}-${version}-${Date.now()}`,
  })
}

export async function listGuideFeedback(params?: Record<string, string | number | undefined>) {
  return get<PageResult<GuideFeedbackItem>>(ep.guide.adminFeedback(), { params })
}

export async function resolveGuideFeedback(feedbackId: string, reason: string, resolutionNote?: string) {
  return patch<GuideFeedbackItem>(ep.guide.adminFeedbackResolve(feedbackId), {
    reason,
    resolutionNote: resolutionNote ?? null,
    idempotencyKey: `fb-resolve-${feedbackId}-${Date.now()}`,
  })
}

export async function ignoreGuideFeedback(feedbackId: string, reason: string, resolutionNote?: string) {
  return patch<GuideFeedbackItem>(ep.guide.adminFeedbackIgnore(feedbackId), {
    reason,
    resolutionNote: resolutionNote ?? null,
    idempotencyKey: `fb-ignore-${feedbackId}-${Date.now()}`,
  })
}

/** 普通用户提交修正建议，走公开接口。 */
export async function submitGuideFeedback(
  guideId: string,
  payload: { type: string; message?: string; anchor?: string },
) {
  return post<GuideFeedbackItem>(ep.guide.feedback(guideId), {
    ...payload,
    idempotencyKey: `fb-${guideId}-${Date.now()}`,
  })
}
