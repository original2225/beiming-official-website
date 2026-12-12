/**
 * 资源中心 — 公开资源列表
 *
 * 后端 `GET /resources` 只返回 PUBLISHED 且可见的资源；`category` 是对象、
 * 版本在 `latestVersion.versionName`、是否可下载看 `downloadAvailable`。
 * 下载次数在 `downloads`（后端 2026-12-05 起从 resource_download_records 聚合），0 次时不显示。
 */
import { useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { withVersionPrefix } from '../../components/content/format'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { TransitionLink } from '../../components/common/TransitionLink'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { getResourceCategories, getResources } from '../../api/modules/public'
import { describeApiError } from '../../api/errorMessages'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { useNavigate } from 'react-router-dom'
import { ResourceCreateDrawer } from '../../components/resource/ResourceCreateDrawer'
import type { ResourceSummary } from '../../types/domain'
import type { PageResult } from '../../types/api'
import { leadSentence } from '../../lib/leadText'
import { MaskReveal, RevealOnScroll } from '../../lib/scrollMotion'

export const RESOURCE_TYPE_LABEL: Record<string, string> = {
  CLIENT_PACK: '客户端整合',
  RESOURCE_PACK: '资源包',
  SHADER_PACK: '光影包',
  MAP_FILE: '地图存档',
  RULE_DOCUMENT: '规则文档',
  ACTIVITY_RESOURCE: '活动资源',
  GUIDE_ATTACHMENT: '指南附件',
  OTHER: '其他',
}

export const VISIBILITY_LABEL: Record<string, string> = {
  PUBLIC: '公开',
  AUTHENTICATED: '需登录',
  MEMBER_ONLY: '仅成员',
  ADMIN_ONLY: '仅管理员',
}

function ResourceCover({ resource }: { resource: ResourceSummary }) {
  const [broken, setBroken] = useState(false)
  if (!resource.coverUrl || broken) {
    return (
      <div className="w-full aspect-video bg-surface-light border-b border-rim flex items-center justify-center">
        <span className="font-display text-3xl text-indigo/50">
          {resource.title.trim().charAt(0) || '资'}
        </span>
      </div>
    )
  }
  return (
    <img
      src={resource.coverUrl}
      alt={resource.title}
      loading="lazy"
      className="w-full aspect-video object-cover border-b border-rim"
      onError={() => setBroken(true)}
    />
  )
}

export function ResourceListPage() {
  const [draft, setDraft] = useState('')
  const [keyword, setKeyword] = useState('')
  const [type, setType] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [categories, setCategories] = useState<{ categoryId: string; name: string }[]>([])
  const [creating, setCreating] = useState(false)
  const role = useAuthStore((state) => state.user?.role)
  const canAdmin = role === 'ADMIN' || role === 'OWNER'
  const navigate = useNavigate()
  const { page, pageSize, goTo, reset } = usePagination({ defaultPageSize: 12 })
  const { data, loading, error, run } = useRequest<PageResult<ResourceSummary>>()

  useEffect(() => {
    getResourceCategories()
      .then((payload) => {
        const raw = payload as { items?: Array<{ categoryId?: unknown; name?: unknown }> }
        setCategories(
          (raw.items ?? []).map((category) => ({
            categoryId: String(category.categoryId ?? ''),
            name: String(category.name ?? ''),
          })),
        )
      })
      .catch(() => setCategories([]))
  }, [])

  useEffect(() => {
    run(() =>
      getResources({
        page,
        pageSize,
        keyword: keyword || undefined,
        type: type || undefined,
        categoryId: categoryId || undefined,
      }),
    )
  }, [run, page, pageSize, keyword, type, categoryId])

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault()
    const next = draft.trim()
    if (next === keyword) return
    setKeyword(next)
    reset()
  }

  const clearFilters = () => {
    setDraft('')
    setKeyword('')
    setType('')
    setCategoryId('')
    reset()
  }

  const filtered = Boolean(keyword || type || categoryId)

  return (
    <PageLayout variant="public">
      <div className="flex items-start justify-between gap-4 flex-wrap mb-2">
        <h1 className="font-display text-2xl text-indigo flex items-center gap-2">
          <Seal text="资" />
          资源中心
        </h1>
        <div className="flex items-center gap-3">
          {canAdmin && (
            <button
              type="button"
              className="text-xs px-3 py-1 border border-rim text-text-secondary hover:border-indigo hover:text-indigo"
              onClick={() => setCreating(true)}
            >
              新建资源
            </button>
          )}
          {data && <span className="text-xs text-text-muted mt-2">共 {data.total} 份资源</span>}
        </div>
      </div>
      <InkStroke className="mb-6" />

      <div className="flex flex-wrap items-center gap-2 mb-4">
        <form onSubmit={submitSearch} role="search" className="flex gap-2">
          <input
            type="search"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="搜索资源标题"
            aria-label="搜索资源"
            className="bg-surface border border-rim text-text-primary px-3 py-1.5 text-sm w-52
              placeholder:text-text-muted focus:border-indigo outline-none"
          />
          <button type="submit" className="btn-ink text-xs px-3 py-1.5 flex items-center gap-1">
            <Search size={13} />
            搜索
          </button>
        </form>
        <select
          value={type}
          onChange={(e) => {
            setType(e.target.value)
            reset()
          }}
          aria-label="按类型筛选"
          className="bg-surface border border-rim text-text-primary px-2 py-1.5 text-xs outline-none focus:border-indigo"
        >
          <option value="">全部类型</option>
          {Object.entries(RESOURCE_TYPE_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={categoryId}
          onChange={(e) => {
            setCategoryId(e.target.value)
            reset()
          }}
          aria-label="按分类筛选"
          className="bg-surface border border-rim text-text-primary px-2 py-1.5 text-xs outline-none focus:border-indigo"
        >
          <option value="">全部分类</option>
          {categories.map((category) => (
            <option key={category.categoryId} value={category.categoryId}>
              {category.name}
            </option>
          ))}
        </select>
        {filtered && (
          <button onClick={clearFilters} className="text-xs text-ochre hover:text-indigo">
            清除筛选
          </button>
        )}
      </div>

      {loading && <LoadingState />}

      {!loading && error && (
        <ErrorState
          message={
            error.code < 0
              ? '网络异常，请检查连接后重试'
              : describeApiError(error.code, error.message)
          }
          onRetry={() =>
            run(() =>
              getResources({
                page,
                pageSize,
                keyword: keyword || undefined,
                type: type || undefined,
                categoryId: categoryId || undefined,
              }),
            )
          }
        />
      )}

      {!loading && !error && !data?.items.length && (
        <EmptyState
          title={filtered ? '没有匹配的资源' : '还没有公开资源'}
          text={
            filtered
              ? '换个关键词或类型再试，也可以清除筛选查看全部。'
              : '客户端、地图、规则文档等资源发布后会出现在这里。'
          }
          action={
            filtered ? (
              <button onClick={clearFilters} className="btn-ink-ghost text-xs px-3 py-1">
                清除筛选
              </button>
            ) : null
          }
        />
      )}

      {!loading && !error && data && data.items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {data.items.map((resource, i) => (
            <RevealOnScroll key={resource.resourceId} delay={(i % 3) * 60}>
            <TransitionLink
              to={ROUTES.RESOURCE_DETAIL.replace(':id', resource.resourceId)}
              state={{ title: resource.title }}
              className="panel-ink overflow-hidden hover:border-indigo flex flex-col"
            >
              {/* 只有真封面才擦入：占位块是「没有图」的表达，给它做动效反而像加载失败。 */}
              {resource.coverUrl ? (
                <MaskReveal>
                  <ResourceCover resource={resource} />
                </MaskReveal>
              ) : (
                <ResourceCover resource={resource} />
              )}
              <div className="p-3 flex-1 flex flex-col">
                <div className="flex items-start justify-between gap-2">
                  <p className="font-display text-sm text-text-primary truncate">{resource.title}</p>
                  {resource.type && (
                    <span className="text-[10px] px-1.5 py-0.5 border border-rim text-ochre shrink-0">
                      {RESOURCE_TYPE_LABEL[resource.type] ?? resource.type}
                    </span>
                  )}
                </div>
                {resource.summary && (
                  <p className="text-xs text-text-muted mt-1">{leadSentence(resource.summary)}</p>
                )}
                <div className="flex items-center gap-2 text-[10px] text-text-muted mt-2 flex-wrap">
                  {resource.category && <span>{resource.category}</span>}
                  {resource.latestVersionName && <span>· {withVersionPrefix(resource.latestVersionName)}</span>}
                  {resource.downloads > 0 && <span>· ↓ {resource.downloads.toLocaleString()}</span>}
                  <span
                    className={resource.downloadAvailable ? 'text-jade' : 'text-text-muted'}
                  >
                    · {resource.downloadAvailable ? '可下载' : '暂无下载'}
                  </span>
                  {resource.visibility && resource.visibility !== 'PUBLIC' && (
                    <span className="px-1.5 py-0.5 border border-rim text-ochre">
                      {VISIBILITY_LABEL[resource.visibility] ?? resource.visibility}
                    </span>
                  )}
                </div>
              </div>
            </TransitionLink>
            </RevealOnScroll>
          ))}
        </div>
      )}

      {!loading && !error && data && data.total > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />
      )}
      {creating && (
        <ResourceCreateDrawer
          onClose={() => setCreating(false)}
          onCreated={(resource) => {
            setCreating(false)
            if (resource?.resourceId) navigate(`/resources/${resource.resourceId}`)
          }}
        />
      )}
    </PageLayout>
  )
}
