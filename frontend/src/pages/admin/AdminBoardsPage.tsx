/**
 * 板块管理 — /admin/boards
 *
 * 以前建板块只有后端接口（`POST /community/admin/boards`），没有任何界面，
 * 管理员想开个新板块得自己发 HTTP 请求。这里补上列表与新建。
 *
 * 两个契约细节别踩：
 * 1. `createBoard` 后端强制 `reason`（validateReason）和 `idempotencyKey`，
 *    少一个就是 400/40001，界面上看着点了、实际没建成。
 * 2. 板块的 `tags` 是「这个板块预置的标签池」，发帖页的「标签」区块取的就是它。
 *    所以这里维护标签 = 给该板块的普通用户提供可选标签，不涉及话题门槛。
 */
import { useCallback, useEffect, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { InkBanner } from '../../components/community/InkBanner'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { FormField } from '../../components/forms/FormField'
import { usePermissions } from '../../hooks/usePermissions'
import { createBoard, getAdminBoards } from '../../api/modules/admin'
import type { AdminBoardView } from '../../types/view-models'

function newKey(): string {
  return `board-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

/** 后端 slug 校验：小写字母数字加连字符。 */
function normalizeSlug(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-|-$/g, '')
}

/**
 * 后端的合法枚举（CommunityModule 的 VISIBILITIES / POST_TYPES）。
 * 别自己发明 PRIVATE —— 后端只认 MEMBER_ONLY / STAFF_ONLY，传错就是 40001。
 */
const VISIBILITY_OPTIONS = [
  { value: 'PUBLIC', label: '公开' },
  { value: 'MEMBER_ONLY', label: '仅成员' },
  { value: 'STAFF_ONLY', label: '仅管理' },
] as const

/** 板块允许的帖子类型，后端要求至少选 1 个（stringList(...,1,10)）。 */
const POST_TYPE_OPTIONS = [
  { value: 'DISCUSSION', label: '讨论' },
  { value: 'QUESTION', label: '提问' },
  { value: 'GUIDE', label: '指南' },
  { value: 'SHOWCASE', label: '展示' },
  { value: 'SUGGESTION', label: '建议' },
  { value: 'ANNOUNCEMENT_DISCUSSION', label: '公告讨论' },
  { value: 'RESOURCE_DISCUSSION', label: '资源讨论' },
] as const

type Visibility = (typeof VISIBILITY_OPTIONS)[number]['value']

interface DraftBoard {
  name: string
  slug: string
  description: string
  tags: string
  visibility: Visibility
  postTypes: string[]
}

const EMPTY_DRAFT: DraftBoard = {
  name: '',
  slug: '',
  description: '',
  tags: '',
  visibility: 'PUBLIC',
  // 默认全选：管理员建板块时很少想一个个勾，但后端不允许空
  postTypes: POST_TYPE_OPTIONS.map((o) => o.value),
}

export function AdminBoardsPage() {
  const { hasRole } = usePermissions()
  // 后端 createBoard 只放 ADMIN / OWNER；HELPER 能看列表但不能建
  const canCreate = hasRole('ADMIN')

  const [boards, setBoards] = useState<AdminBoardView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [draft, setDraft] = useState<DraftBoard>(EMPTY_DRAFT)
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [created, setCreated] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const result = await getAdminBoards()
      // 后端返回分页对象 { items, total }，不是裸数组
      const page = result as { items?: AdminBoardView[] } | null
      setBoards(page?.items ?? [])
    } catch (e) {
      setError(e instanceof Error ? e.message : '加载失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const submit = async () => {
    setFormError(null)
    setCreated(null)

    const name = draft.name.trim()
    const slug = normalizeSlug(draft.slug || name)
    const description = draft.description.trim()

    if (name.length < 2 || name.length > 40) {
      setFormError('板块名称需要 2–40 个字。')
      return
    }
    if (!slug) {
      setFormError('请填一个英文短名（slug），用于地址栏。')
      return
    }
    if (description.length < 1 || description.length > 300) {
      setFormError('板块简介需要 1–300 个字。')
      return
    }

    const tags = draft.tags
      .split(/[,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 12)

    setSubmitting(true)
    try {
      if (draft.postTypes.length === 0) {
        setFormError('至少选一种允许的帖子类型。')
        return
      }

      await createBoard({
        name,
        slug,
        description,
        visibility: draft.visibility,
        allowedPostTypes: draft.postTypes,
        tags,
        // 后端两个必填：reason 进审计，idempotencyKey 防重复提交
        reason: `create board ${slug}`,
        idempotencyKey: newKey(),
      })
      setCreated(name)
      setDraft(EMPTY_DRAFT)
      await load()
    } catch (e) {
      // 不解成「保存失败」这种空话：把后端返回的原话透出来，才知道是重名还是校验不过
      setFormError(e instanceof Error ? e.message : '创建失败')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <PageLayout variant="admin">
      <div className="mx-auto max-w-5xl">
        <InkBanner
          title="板块"
          seal="版"
          subtitle="社区的板块与预置标签。板块下的标签会成为该板块发帖时的可选标签。"
        />

        <div className="mb-4 flex items-center justify-between">
          <span className="text-sm text-text-muted">{loading ? '加载中' : `共 ${boards.length} 个板块`}</span>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="flex items-center gap-1.5 rounded-md border border-rim px-3 py-1.5 text-sm text-text-secondary
              transition-colors hover:border-indigo hover:text-indigo disabled:opacity-50"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            刷新
          </button>
        </div>

        {loading && boards.length === 0 && <LoadingState />}
        {error && boards.length === 0 && <ErrorState message={error} onRetry={() => void load()} />}
        {error && boards.length > 0 && <p className="mb-3 text-sm text-red-400">{error}</p>}

        {!loading && !error && boards.length === 0 && (
          <EmptyState title="还没有板块" text="社区至少需要一个板块才能发帖。" />
        )}

        {boards.length > 0 && (
          <ul className="space-y-3">
            {boards.map((board) => (
              <li key={board.boardId} className="panel-ink p-4">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <h3 className="font-display text-base text-text-primary">{board.name}</h3>
                  <span className="text-xs text-text-muted">/{board.slug}</span>
                  {board.status && board.status !== 'ACTIVE' && (
                    <span className="text-xs text-ochre">{board.status}</span>
                  )}
                  {board.visibility && board.visibility !== 'PUBLIC' && (
                    <span className="text-xs text-text-muted">
                      {board.visibility === 'STAFF_ONLY' ? '仅管理可见' : '仅成员可见'}
                    </span>
                  )}
                </div>
                {board.description && (
                  <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{board.description}</p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-text-muted">
                  <span>{board.postCount ?? 0} 篇帖子</span>
                  {board.tags && board.tags.length > 0 && <span>标签：{board.tags.join('、')}</span>}
                </div>
              </li>
            ))}
          </ul>
        )}

        <section className="panel-ink mt-8 p-5">
          <h2 className="font-display text-base text-text-primary">新建板块</h2>
          {!canCreate && (
            <p className="mt-2 text-sm text-text-muted">
              新建板块需要管理员权限。你可以查看板块与标签配置，但不能新建。
            </p>
          )}

          {canCreate && (
            <div className="mt-4 grid gap-4">
              <FormField label="名称 *（2–40 字）" error={formError?.startsWith('板块名称') ? formError : undefined}>
                <input
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                  maxLength={40}
                  className="input-ink w-full"
                  placeholder="例如：公告"
                />
              </FormField>

              <FormField label="地址短名（小写字母/数字/连字符；留空按名称生成）">
                <input
                  value={draft.slug}
                  onChange={(e) => setDraft({ ...draft, slug: e.target.value })}
                  maxLength={32}
                  className="input-ink w-full"
                  placeholder="announcements"
                />
              </FormField>

              <FormField label="简介 *（1–300 字）">
                <textarea
                  value={draft.description}
                  onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  maxLength={300}
                  rows={3}
                  className="input-ink w-full"
                  placeholder="这个板块用来做什么"
                />
              </FormField>

              <FormField label="预置标签（逗号或空格分隔，最多 12 个）">
                <input
                  value={draft.tags}
                  onChange={(e) => setDraft({ ...draft, tags: e.target.value })}
                  className="input-ink w-full"
                  placeholder="公告, 活动, 更新"
                />
              </FormField>

              <FormField label="可见性">
                <select
                  value={draft.visibility}
                  onChange={(e) => setDraft({ ...draft, visibility: e.target.value as Visibility })}
                  className="input-ink w-full"
                >
                  {VISIBILITY_OPTIONS.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="允许的帖子类型（至少一种）">
                <div className="flex flex-wrap gap-2">
                  {POST_TYPE_OPTIONS.map((o) => {
                    const on = draft.postTypes.includes(o.value)
                    return (
                      <button
                        key={o.value}
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            postTypes: on
                              ? draft.postTypes.filter((v) => v !== o.value)
                              : [...draft.postTypes, o.value],
                          })
                        }
                        className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                          on
                            ? 'border-indigo bg-indigo/15 text-indigo'
                            : 'border-rim text-text-muted hover:text-text-secondary'
                        }`}
                      >
                        {o.label}
                      </button>
                    )
                  })}
                </div>
              </FormField>

              {formError && <p className="text-sm text-red-400">{formError}</p>}
              {created && <p className="text-sm text-jade">板块「{created}」已创建。</p>}

              <div>
                <button
                  type="button"
                  onClick={() => void submit()}
                  disabled={submitting}
                  className="btn-ink inline-flex items-center gap-1.5 text-sm disabled:opacity-50"
                >
                  <Plus size={14} />
                  {submitting ? '创建中…' : '创建板块'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </PageLayout>
  )
}