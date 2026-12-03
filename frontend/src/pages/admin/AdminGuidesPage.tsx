/**
 * 指南管理 —— 编辑、看版本、撤回。
 *
 * 三条不能凭直觉改的地方：
 *
 * 1. **撤回有 7 天窗口**。后端只放行 7 天内的版本，更早的回 `409/43916`。
 *    页面上按版本时间自己算一遍，超期的按钮直接置灰并写明原因 ——
 *    让人点了才看到英文错误码是最差的体验。
 * 2. **每次保存都要 `reason`**。这是审计字段，后端缺了回 `400/40001`。
 *    表单里先拦，空着不让提交。
 * 3. **状态不是 `DRAFT/PUBLISHED` 那么简单**。后端是
 *    `DRAFT → PENDING_REVIEW → APPROVED →（publish 补 publishedAt）→ OFFLINE`，
 *    另外还有 `REJECTED/NEEDS_CHANGES/ARCHIVED/DELETED`。`APPROVED` 只代表审核通过，
 *    `publishedAt` 为空时对外仍不可见。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useParams } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { usePermissions } from '../../hooks/usePermissions'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'
import {
  getAdminGuide,
  listAdminGuides,
  listGuideVersions,
  patchAdminGuide,
  restoreGuideVersion,
  type AdminGuideArticle,
  type GuideVersionItem,
} from '../../api/modules/guideAdmin'

const STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_REVIEW: '待审核',
  APPROVED: '已通过',
  REJECTED: '已驳回',
  NEEDS_CHANGES: '待修改',
  PUBLISHED: '已发布',
  OFFLINE: '已下线',
  ARCHIVED: '已归档',
  DELETED: '已删除',
}

const RESTORE_WINDOW_DAYS = 7

/** 版本是否还在撤回窗口内。用后端给的时间算，不猜。 */
function canRestore(version: GuideVersionItem): boolean {
  const created = Date.parse(version.createdAt)
  if (Number.isNaN(created)) return false
  return Date.now() - created <= RESTORE_WINDOW_DAYS * 24 * 60 * 60 * 1000
}

/** 把接口错误翻成人话。`describeApiError` 收的是错误码，不是异常对象。 */
function describeError(error: unknown): string {
  if (error instanceof ApiError) return describeApiError(error.code, error.message)
  return '请求失败，请稍后重试。'
}

export function AdminGuidesPage() {
  const { hasRole } = usePermissions()
  // 指南的写入口只给 ADMIN/OWNER；HELPER 能进页面看内容，但改动要走管理员。
  const canEdit = hasRole('ADMIN')
  const [articles, setArticles] = useState<AdminGuideArticle[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [keyword, setKeyword] = useState('')

  const [selected, setSelected] = useState<AdminGuideArticle | null>(null)
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [body, setBody] = useState('')
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const [versions, setVersions] = useState<GuideVersionItem[]>([])
  const [showVersions, setShowVersions] = useState(false)

  const loadList = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const page = await listAdminGuides({ pageSize: 100, keyword: keyword.trim() || undefined })
      setArticles(page.items ?? [])
    } catch (err) {
      setError(describeError(err))
    } finally {
      setLoading(false)
    }
  }, [keyword])

  useEffect(() => {
    void loadList()
  }, [loadList])

  /**
   * 通知里的链接是 `/admin/guides/{guideId}`，点进来要直接停在那篇上，
   * 而不是让人自己在列表里再找一遍。
   */
  const { guideId: routeGuideId } = useParams<{ guideId?: string }>()
  const autoOpened = useRef<string | null>(null)
  useEffect(() => {
    if (!routeGuideId || articles.length === 0) return
    if (autoOpened.current === routeGuideId) return
    const target = articles.find((item) => item.guideId === routeGuideId)
    if (!target) return
    autoOpened.current = routeGuideId
    void openArticle(target)
    // openArticle 每次渲染都是新引用，放进依赖会反复触发；这里只按路由参数与列表变化走。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeGuideId, articles])

  const openArticle = async (article: AdminGuideArticle) => {
    setNotice(null)
    setFormError(null)
    setReason('')
    setShowVersions(false)
    setVersions([])
    setSelected(article)
    setTitle(article.title)
    setSummary(article.summary ?? '')
    setBody(article.body ?? '')
    try {
      // 列表视图不一定带全量正文，详情再拉一次。
      const detail = await getAdminGuide(article.guideId)
      setSelected(detail)
      setTitle(detail.title)
      setSummary(detail.summary ?? '')
      setBody(detail.body ?? '')
    } catch (err) {
      setFormError(describeError(err))
    }
  }

  const save = async () => {
    if (!selected) return
    if (!reason.trim()) {
      setFormError('保存需要填写修改原因，这条原因会进审计记录。')
      return
    }
    setSaving(true)
    setFormError(null)
    setNotice(null)
    try {
      const updated = await patchAdminGuide(selected.guideId, {
        title: title.trim(),
        summary: summary.trim(),
        body,
        reason: reason.trim(),
      })
      setSelected(updated)
      setNotice(`已保存，当前第 ${updated.currentVersion} 版。所有管理员都收到了一条修改通知。`)
      setReason('')
      await loadList()
    } catch (err) {
      setFormError(describeError(err))
    } finally {
      setSaving(false)
    }
  }

  const loadVersions = async () => {
    if (!selected) return
    try {
      const data = await listGuideVersions(selected.guideId)
      const items = (data.items ?? []).slice().sort((a, b) => b.version - a.version)
      setVersions(items)
      setShowVersions(true)
    } catch (err) {
      setFormError(describeError(err))
    }
  }

  const restore = async (version: GuideVersionItem) => {
    if (!selected) return
    const input = window.prompt(`把《${selected.title}》撤回到第 ${version.version} 版。\n请填写撤回原因（会进审计，也会通知其他管理员）：`)
    if (input === null) return
    if (!input.trim()) {
      setFormError('撤回必须填写原因。')
      return
    }
    try {
      const updated = await restoreGuideVersion(selected.guideId, version.version, input.trim())
      setSelected(updated)
      setTitle(updated.title)
      setSummary(updated.summary ?? '')
      setBody(updated.body ?? '')
      setNotice(`已撤回到第 ${version.version} 版，现在是第 ${updated.currentVersion} 版。`)
      setShowVersions(false)
      await loadList()
    } catch (err) {
      setFormError(describeError(err))
    }
  }

  return (
    <PageLayout variant="admin">
      <h1 className="font-display text-2xl text-indigo mb-2 flex items-center gap-2">
        <Seal text="指" />
        指南管理
      </h1>
      <p className="text-sm text-text-muted mb-4">
        这里改的是官网「指南」板块的正文。保存后所有管理员都会收到通知，7 天内可以撤回这次修改。
      </p>
      <InkStroke className="mb-4" />

      <div className="panel-ink mb-4 flex flex-wrap items-center gap-3 p-3">
        <input
          className="min-w-[16rem] flex-1 border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
          placeholder="按标题、正文、slug 搜索"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <button
          className="border border-rim px-4 py-2 text-sm text-ochre hover:border-ochre"
          onClick={() => void loadList()}
        >
          查询
        </button>
        <span className="text-xs text-text-muted">共 {articles.length} 篇</span>
      </div>

      {error && <p className="mb-3 text-sm text-oxblood">{error}</p>}
      {loading && <LoadingState />}
      {!loading && articles.length === 0 && <EmptyState title="没有匹配的指南" text="换个关键词试试。" />}

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className="panel-ink max-h-[36rem] overflow-auto">
          {articles.map((article) => (
            <button
              key={article.guideId}
              className={`block w-full border-b border-rim px-3 py-2 text-left hover:bg-surface ${
                selected?.guideId === article.guideId ? 'bg-surface' : ''
              }`}
              onClick={() => void openArticle(article)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm text-text-primary">{article.title}</span>
                <span className="shrink-0 text-xs text-text-muted">
                  {STATUS_LABELS[article.status] ?? article.status}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs text-text-muted">
                <span className="truncate">{article.category?.name ?? article.categoryId ?? '未分类'}</span>
                <span>·</span>
                <span>第 {article.currentVersion} 版</span>
              </div>
            </button>
          ))}
        </div>

        <div className="panel-ink p-4">
          {!selected && (
            <p className="text-sm text-text-muted">左侧选一篇指南开始编辑。</p>
          )}
          {selected && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs text-text-muted">
                  {selected.guideId} · 第 {selected.currentVersion} 版
                </span>
                <div className="flex gap-2">
                  {canEdit && (
                    <button
                      className="border border-rim px-3 py-1 text-xs text-ochre hover:border-ochre"
                      onClick={() => void loadVersions()}
                    >
                      版本记录
                    </button>
                  )}
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">标题</span>
                <input
                  className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">摘要</span>
                <input
                  className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
                  value={summary}
                  onChange={(event) => setSummary(event.target.value)}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">正文（Markdown）</span>
                <textarea
                  className="min-h-[18rem] border border-rim bg-transparent px-3 py-2 font-mono text-xs leading-relaxed text-text-primary outline-none"
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">修改原因（必填，会进审计并通知其他管理员）</span>
                <input
                  className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
                  placeholder="例如：修正 Java 版本要求"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>

              {formError && <p className="text-sm text-oxblood">{formError}</p>}
              {notice && <p className="text-sm text-jade">{notice}</p>}

              <div className="flex flex-wrap items-center gap-2">
                {canEdit ? (
                  <>
                    <button
                      className="border border-ochre bg-ochre/10 px-4 py-2 text-sm text-ochre hover:bg-ochre/20 disabled:opacity-50"
                      disabled={saving}
                      onClick={() => void save()}
                    >
                      {saving ? '保存中…' : '保存修改'}
                    </button>
                    <span className="text-xs text-text-muted">
                      保存后生成新版本，7 天内可在「版本记录」里撤回。
                    </span>
                  </>
                ) : (
                  <span className="text-xs text-text-muted">
                    你可以查看指南内容；修改需要管理员权限。
                  </span>
                )}
              </div>

              {showVersions && (
                <div className="border-t border-rim pt-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm text-text-primary">版本记录</span>
                    <button
                      className="text-xs text-text-muted hover:text-ochre"
                      onClick={() => setShowVersions(false)}
                    >
                      收起
                    </button>
                  </div>
                  <div className="max-h-64 overflow-auto">
                    {versions.map((version) => {
                      const allowed = canRestore(version)
                      return (
                        <div
                          key={version.version}
                          className="flex items-center justify-between gap-2 border-b border-rim py-2 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="text-text-primary">
                              第 {version.version} 版 · {version.sourceAction}
                              {version.restoredFromVersion ? `（来自第 ${version.restoredFromVersion} 版）` : ''}
                            </div>
                            <div className="text-text-muted">
                              <TimeDisplay iso={version.createdAt} /> · {version.createdBy}
                              {version.reason ? ` · ${version.reason}` : ''}
                            </div>
                          </div>
                          <button
                            className="shrink-0 border border-rim px-2 py-1 text-ochre hover:border-ochre disabled:cursor-not-allowed disabled:opacity-40"
                            disabled={!allowed}
                            title={allowed ? '撤回这一版' : `超过 ${RESTORE_WINDOW_DAYS} 天，不能撤回`}
                            onClick={() => void restore(version)}
                          >
                            撤回
                          </button>
                        </div>
                      )
                    })}
                    {versions.length === 0 && (
                      <p className="py-2 text-xs text-text-muted">还没有版本记录。</p>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-text-muted">
                    只允许撤回 {RESTORE_WINDOW_DAYS} 天内的修改；更早的版本已被后续改动覆盖过，一键还原会把后来补充的内容一起抹掉。
                  </p>
                </div>
              )}

              <div className="border-t border-rim pt-3">
                <span className="mb-2 block text-xs text-text-muted">正文预览</span>
                <Prose text={body} />
              </div>
            </div>
          )}
        </div>
      </div>
    </PageLayout>
  )
}
