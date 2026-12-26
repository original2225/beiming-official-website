/**
 * 资源中心 — 公开资源列表
 *
 * 后端 `GET /resources` 只返回 PUBLISHED 且可见的资源；`category` 是对象、
 * 版本在 `latestVersion.versionName`、是否可下载看 `downloadAvailable`。
 * 下载次数在 `downloads`（后端 2026-12-05 起从 resource_download_records 聚合），0 次时不显示。
 */
import { useCallback, useEffect, useState } from 'react'
import { Search } from 'lucide-react'
import { withVersionPrefix } from '../../components/content/format'
import { PageLayout } from '../../components/layout/PageLayout'
import { LibraryShell } from '../../components/library/LibraryShell'
import { RESOURCE_DRAG_MIME } from '../../components/library/LibrarySide'
import { patchResource } from '../../api/modules/resourceAdmin'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Pagination } from '../../components/data-display/Pagination'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { getResourceCategories, getResources } from '../../api/modules/public'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ResourceCreateDrawer } from '../../components/resource/ResourceCreateDrawer'
import type { ResourceSummary } from '../../types/domain'
import type { PageResult } from '../../types/api'
import { leadSentence } from '../../lib/leadText'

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

/** 没有封面时占位用的印章字——取资源类型的第一层含义，比空白或随机字母好认。 */
const TYPE_SEAL: Record<string, string> = {
  CLIENT_PACK: '整',
  RESOURCE_PACK: '材',
  SHADER_PACK: '影',
  MAP_FILE: '图',
  RULE_DOCUMENT: '规',
  ACTIVITY_RESOURCE: '活',
  GUIDE_ATTACHMENT: '附',
  OTHER: '资',
}

/**
 * 资源缩略图（2026-12-26 花蝉要求）。
 *
 * 三层兜底，依次降级——**任何一层都不能把整行渲染崩掉**：
 *   1. `coverUrl` 有值 → 显示封面图
 *   2. 图片加载失败（404 / 外链挂了）→ 退到印章字
 *   3. 连 coverUrl 都没有 → 直接印章字
 *
 * 用 `<img>` 而不是 CSS background-image：background 加载失败时浏览器静默留白，
 * 用户看到的就是一个空格子，既不知道是没封面还是挂了；`onError` 才能察觉并降级。
 */
function ResourceThumb({ resource }: { resource: ResourceSummary }) {
  const [broken, setBroken] = useState(false)
  const seal = TYPE_SEAL[resource.type ?? ''] ?? '资'
  const showImage = Boolean(resource.coverUrl) && !broken

  return (
    <span className="grid h-9 w-12 shrink-0 place-items-center overflow-hidden rounded-[4px] border border-rim bg-rice-50">
      {showImage ? (
        <img
          src={resource.coverUrl}
          alt=""
          loading="lazy"
          className="h-full w-full object-cover"
          onError={() => setBroken(true)}
        />
      ) : (
        <span className="font-display text-sm text-ochre" aria-hidden>
          {seal}
        </span>
      )}
    </span>
  )
}


export function ResourceListPage() {
  const [draft, setDraft] = useState('')
  const [keyword, setKeyword] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [categories, setCategories] = useState<{ categoryId: string; name: string }[]>([])
  const [creating, setCreating] = useState(false)
  /** 拖动归类后的提示。资源和分类都异步，用户需要一句话确认「刚才那一下生效了」。 */
  const [dropNotice, setDropNotice] = useState<{ tone: 'ok' | 'err'; text: string } | null>(null)
  const role = useAuthStore((state) => state.user?.role)
  const canAdmin = role === 'ADMIN' || role === 'OWNER'
  const navigate = useNavigate()
  /**
   * 类型筛选以 URL `?type=` 为准：左侧图标栏是按类型分区的导航（客户端整合/资源包/光影包…），
   * 分区要能直接分享、刷新不丢。下拉框改动时同步写回地址栏，两条路共用一个真源。
   * 非法的 type 值一律当「全部」处理，避免手改地址栏把页面筛成空。
   */
  const [searchParams, setSearchParams] = useSearchParams()
  const typeParam = searchParams.get('type') ?? ''
  const type = typeParam in RESOURCE_TYPE_LABEL ? typeParam : ''
  const setType = (next: string) => {
    const params = new URLSearchParams(searchParams)
    if (next) params.set('type', next)
    else params.delete('type')
    setSearchParams(params, { replace: true })
    reset()
  }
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

  /**
   * 把资源拖到左栏某个分类上 = 改它的 type（2026-12-26）。
   *
   * 三件事必须做全，少一件都会让用户以为「拖了但没反应」：
   *   1. 成功后重新拉列表（不刷新就得手动 F5 才看见变化）
   *   2. 失败要把原因说出来——权限不足(42001)和网络错给同一句话等于没说
   *   3. 拖到它原本所在的分类不请求，直接返回（避免无意义的审计记录）
   */
  const moveResourceToType = useCallback(
    async (resourceId: string, nextType: string) => {
      const current = (data?.items ?? []).find((item) => item.resourceId === resourceId)
      if (current && current.type === nextType) return
      const label = RESOURCE_TYPE_LABEL[nextType] ?? nextType
      try {
        await patchResource(resourceId, { type: nextType, reason: `资源库拖动归类：改为 ${label}` })
        setDropNotice({ tone: 'ok', text: `已移动到「${label}」` })
        run(() =>
          getResources({
            page,
            pageSize,
            keyword: keyword || undefined,
            type: type || undefined,
            categoryId: categoryId || undefined,
          }),
        )
      } catch (err) {
        setDropNotice({
          tone: 'err',
          text: err instanceof ApiError ? describeApiError(err.code, err.message) : '移动失败，请重试',
        })
      }
    },
    [data?.items, run, page, pageSize, keyword, type, categoryId],
  )

  return (
    <PageLayout variant="public">
      <LibraryShell
        onResourceDrop={moveResourceToType}
        trail={type ? ['资源库', RESOURCE_TYPE_LABEL[type] ?? type] : ['资源库']}
        actions={
          <>
            {data && <span className="text-xs text-text-muted">共 {data.total} 份资源</span>}
            {canAdmin && (
              <button
                type="button"
                className="text-xs px-3 py-1.5 border border-rim text-text-secondary hover:border-indigo hover:text-indigo"
                onClick={() => setCreating(true)}
              >
                新建资源
              </button>
            )}
          </>
        }
        bar={
          <div className="flex flex-wrap items-center gap-2">
            <form onSubmit={submitSearch} role="search" className="flex gap-2">
              <input
                type="search"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="搜索资源标题"
                aria-label="搜索资源"
                className="bg-surface-light border border-rim text-text-primary px-3 py-1.5 text-sm w-52
                  placeholder:text-text-muted focus:border-indigo outline-none"
              />
              <button type="submit" className="btn-ink text-xs px-3 py-1.5 flex items-center gap-1">
                <Search size={13} />
                搜索
              </button>
            </form>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              aria-label="按类型筛选"
              className="bg-surface-light border border-rim text-text-primary px-2 py-1.5 text-xs outline-none focus:border-indigo"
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
              className="bg-surface-light border border-rim text-text-primary px-2 py-1.5 text-xs outline-none focus:border-indigo"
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
        }
      >

      {loading && <LoadingState />}

      {dropNotice && (
        <p
          role="status"
          className={
            dropNotice.tone === 'ok'
              ? 'mb-3 rounded-md border-l-2 border-jade bg-jade/5 px-3 py-2 text-xs text-jade'
              : 'mb-3 rounded-md border-l-2 border-cinnabar bg-cinnabar/5 px-3 py-2 text-xs text-cinnabar'
          }
        >
          {dropNotice.text}
        </p>
      )}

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
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-separate border-spacing-y-1.5 text-left">
            <thead>
              <tr className="text-[13px] text-text-muted">
                <th scope="col" className="w-14 px-4 py-0 font-normal">
                  <span className="sr-only">缩略图</span>
                </th>
                <th scope="col" className="px-4 py-0 font-normal">名称</th>
                <th scope="col" className="px-4 py-0 font-normal w-32">类型</th>
                <th scope="col" className="px-4 py-0 font-normal w-28">版本</th>
                <th scope="col" className="px-4 py-0 font-normal w-24">下载</th>
                <th scope="col" className="px-4 py-0 font-normal w-24">可见性</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((resource) => (
                <tr
                  key={resource.resourceId}
                  className="group cursor-grab active:cursor-grabbing"
                  draggable
                  onDragStart={(event) => {
                    // 拖到左栏分类上就改成那一类（2026-12-26）。
                    // 用自定义 MIME，落点才分得清「拖资源」和「拖一段文字」。
                    event.dataTransfer.setData(RESOURCE_DRAG_MIME, resource.resourceId)
                    event.dataTransfer.effectAllowed = 'move'
                  }}
                >
                  {/* 缩略图（2026-12-26 花蝉要求上线）：有 coverUrl 就显示封面，
                      没有就按资源类型给一个印章字占位——比一排空白格子好认。 */}
                  <td className="rounded-l-[8px] border-y border-l border-rim bg-surface-light px-4 py-3 align-middle group-hover:border-rim-active">
                    <Link
                      to={ROUTES.RESOURCE_DETAIL.replace(':id', resource.resourceId)}
                      state={{ title: resource.title }}
                      className="block"
                      tabIndex={-1}
                      aria-hidden
                    >
                      <ResourceThumb resource={resource} />
                    </Link>
                  </td>
                  <td className="border-y border-rim bg-surface-light px-4 py-3 align-middle group-hover:border-rim-active">
                    <Link
                      to={ROUTES.RESOURCE_DETAIL.replace(':id', resource.resourceId)}
                      state={{ title: resource.title }}
                      className="block min-w-0"
                    >
                      <span className="block truncate text-sm font-medium text-text-primary group-hover:text-indigo">
                        {resource.title}
                      </span>
                      {resource.summary && (
                        <span className="mt-0.5 block truncate text-xs text-text-muted">
                          {leadSentence(resource.summary)}
                        </span>
                      )}
                    </Link>
                  </td>
                  <td className="border-y border-rim bg-surface-light px-4 py-3 align-middle group-hover:border-rim-active">
                    {resource.type ? (
                      <span className="inline-block whitespace-nowrap rounded-[4px] border border-rim px-1.5 py-0.5 text-[11px] text-ochre">
                        {RESOURCE_TYPE_LABEL[resource.type] ?? resource.type}
                      </span>
                    ) : (
                      <span className="text-xs text-text-muted">—</span>
                    )}
                  </td>
                  <td className="border-y border-rim bg-surface-light px-4 py-3 align-middle text-xs text-text-muted group-hover:border-rim-active">
                    {resource.latestVersionName ? withVersionPrefix(resource.latestVersionName) : '—'}
                  </td>
                  <td className="border-y border-rim bg-surface-light px-4 py-3 align-middle text-xs text-text-muted group-hover:border-rim-active">
                    <span className={resource.downloadAvailable ? 'text-jade' : undefined}>
                      {resource.downloadAvailable ? '可下载' : '暂无下载'}
                    </span>
                    {resource.downloads > 0 && (
                      <span className="ml-1.5">↓ {resource.downloads.toLocaleString()}</span>
                    )}
                  </td>
                  <td className="rounded-r-[8px] border-y border-r border-rim bg-surface-light px-4 py-3 align-middle group-hover:border-rim-active">
                    {resource.visibility && resource.visibility !== 'PUBLIC' ? (
                      <span className="inline-block whitespace-nowrap rounded-[4px] border border-rim px-1.5 py-0.5 text-[11px] text-ochre">
                        {VISIBILITY_LABEL[resource.visibility] ?? resource.visibility}
                      </span>
                    ) : (
                      <span className="text-xs text-text-muted">公开</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
      </LibraryShell>
    </PageLayout>
  )
}
