/**
 * 资源中心 — 公开资源列表
 *
 * 后端 `GET /resources` 只返回 PUBLISHED 且可见的资源；`category` 是对象、
 * 版本在 `latestVersion.versionName`、是否可下载看 `downloadAvailable`。
 * 下载次数在 `downloads`（后端 2026-12-05 起从 resource_download_records 聚合），0 次时不显示。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckSquare, Download, Grid2X2, LayoutList, Search } from 'lucide-react'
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
import { readFlag, writeFlag } from '../../utils/persistedFlag'
import { cn } from '../../utils/cn'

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

/** 列表 / 宫格视图偏好。persistedFlag 只存布尔，所以存「是否宫格」。 */
const GRID_KEY = 'library_resource_grid'

/**
 * 排序（2026-12-26）。后端 `GET /api/v1/resources` 早就支持 `sort`，
 * 公开接口的允许集合是 publishedAt_desc / updatedAt_desc / title_asc / downloadUpdatedAt_desc
 * （`ResourceModule.publicResources` 里 requireSort 白名单）—— 前端一直没接，
 * 所以列表只能按默认的发布时间倒序看。这里把这四个接出来。
 *
 * 只放后端认的值：自己编一个逗号会被 400/40003 invalid sort 顶回来。
 */
const SORT_OPTIONS = [
  { value: 'publishedAt_desc', label: '最近发布' },
  { value: 'updatedAt_desc', label: '最近更新' },
  { value: 'downloadUpdatedAt_desc', label: '最近有下载' },
  { value: 'title_asc', label: '名称 A→Z' },
] as const
type ResourceSort = (typeof SORT_OPTIONS)[number]['value']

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
  /** 列表 / 宫格视图。落盘的理由同左栏折叠：这是「我这台机器习惯怎么用」。 */
  const [grid, setGrid] = useState(() => readFlag(GRID_KEY, false))
  const [sort, setSort] = useState<ResourceSort>('publishedAt_desc')
  /**
   * 框选（2026-12-26）。存的是 resourceId 集合。
   *
   * 为什么要自己算矩形而不是用现成的复选框列表：云盘那套的核心手感是
   * 「在空白处按住拖一个框，框到谁选谁」。用复选框只能一个个点，长列表很慢。
   * 但框选本身不改数据、没有后端接口，纯粹是界面层选择态 —— 批量操作要有
   * 后端契约才能上线，所以这里只做「选中」和「看清选了哪些」，
   * 不摆一个点了没反应的「批量下载」按钮。
   */
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const [marquee, setMarquee] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const dragStart = useRef<{ x: number; y: number; additive: boolean } | null>(null)
  /** 框选刚收尾时置 true，让紧随其后的 click 自己消费一次（见上面第 ③ 条）。 */
  const mqMoved = useRef(false)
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

  /**
   * 框选三件套（2026-11-30 在云盘那边踩出来的，缺一个就坏）：
   *   ① 起手必须在空白处 —— 点在行上放行，否则「拖已选中的行去别处」会变成框选；
   *   ② preventDefault + body 挂类 —— 只做前者选区可能已经开始，只做后者会禁掉整页复制；
   *   ③ 松手后浏览器补发的那次 click 要吞掉 —— 不吞的话刚框中的行会被 toggle 掉，
   *      现象是「框选完少选一个」。
   */
  const rowPick = (resourceId: string, additive: boolean) => {
    setSelected((prev) => {
      const next = new Set(additive ? prev : [])
      if (prev.has(resourceId) && additive) next.delete(resourceId)
      else next.add(resourceId)
      return next
    })
  }

  const onSurfaceMouseDown = (event: React.MouseEvent<HTMLDivElement>) => {
    // ① 点在行/链接/按钮上放行
    if ((event.target as HTMLElement).closest('[data-resource-row], a, button')) return
    if (event.button !== 0) return
    // ② 防止原生文本选择
    event.preventDefault()
    document.body.classList.add('mq-dragging')
    const additive = event.ctrlKey || event.metaKey || event.shiftKey
    dragStart.current = { x: event.clientX, y: event.clientY, additive }
    if (!additive) setSelected(new Set())
    setMarquee({ x: event.clientX, y: event.clientY, w: 0, h: 0 })
  }

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const start = dragStart.current
      if (!start) return
      const left = Math.min(start.x, event.clientX)
      const top = Math.min(start.y, event.clientY)
      const width = Math.abs(event.clientX - start.x)
      const height = Math.abs(event.clientY - start.y)
      setMarquee({ x: left, y: top, w: width, h: height })
      // 命中判定：每次移动都重算，不做增量（行数最多一页 12 个，重算比维护状态简单可靠）
      if (width < 4 && height < 4) return
      const hits = new Set<string>()
      document.querySelectorAll<HTMLElement>('[data-resource-row]').forEach((element) => {
        const rect = element.getBoundingClientRect()
        const overlaps = rect.left < left + width && rect.right > left
          && rect.top < top + height && rect.bottom > top
        if (overlaps) {
          const id = element.dataset.resourceRow
          if (id) hits.add(id)
        }
      })
      setSelected((prev) => new Set(start.additive ? [...prev, ...hits] : [...hits]))
    }
    const onUp = () => {
      if (!dragStart.current) return
      dragStart.current = null
      document.body.classList.remove('mq-dragging')
      setMarquee(null)
      // ③ 标记「这次松手是框选收尾」，让紧随其后的 click 自己消费掉一次
      mqMoved.current = true
      window.setTimeout(() => { mqMoved.current = false }, 0)
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
      document.body.classList.remove('mq-dragging')
    }
  }, [])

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
        sort,
      }),
    )
  }, [run, page, pageSize, keyword, type, categoryId, sort])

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
            sort,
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
            <div className="ml-auto flex items-center gap-2">
              {/* 排序：后端白名单四个值，这里一一对应。切换时退回第一页 ——
                  排序变了页码含义也变了，停在原页会看到「顺序变了但位置奇怪」。 */}
              <select
                value={sort}
                onChange={(event) => {
                  setSort(event.target.value as ResourceSort)
                  reset()
                }}
                aria-label="排序方式"
                className="rounded-[6px] border border-rim bg-surface-light px-1.5 py-1 text-xs text-text-primary"
              >
                {SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>{option.label}</option>
                ))}
              </select>
              {selected.size > 0 && (
                <span className="flex items-center gap-1.5 text-xs text-indigo" role="status">
                  <CheckSquare size={13} aria-hidden />
                  已选 {selected.size} 项
                  <button
                    type="button"
                    onClick={() => setSelected(new Set())}
                    className="text-text-muted hover:text-foreground"
                  >
                    取消
                  </button>
                </span>
              )}
              <button
                type="button"
                onClick={() => {
                  const next = !grid
                  setGrid(next)
                  writeFlag(GRID_KEY, next)
                }}
                aria-label={grid ? '切换为列表视图' : '切换为宫格视图'}
                title={grid ? '列表视图' : '宫格视图'}
                className="grid h-7 w-7 place-items-center rounded-[6px] border border-rim text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
              >
                {grid ? <LayoutList size={14} /> : <Grid2X2 size={14} />}
              </button>
            </div>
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
                sort,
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
        <div
          ref={surfaceRef}
          onMouseDown={onSurfaceMouseDown}
          className={cn('relative select-none', marquee && 'cursor-crosshair')}
        >
          {/* 框选矩形：fixed + 视口坐标，pointer-events:none 压过列表。
              配色走淡墨而不是系统蓝 —— 纯蓝块看起来像浏览器自带控件。 */}
          {marquee && (
            <div
              aria-hidden
              className="pointer-events-none fixed z-40 rounded-[2px] border border-indigo/50 bg-indigo/[0.07]"
              style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
            />
          )}

          {grid ? (
            <div className="grid grid-cols-2 gap-3 pb-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {data.items.map((resource) => {
                const picked = selected.has(resource.resourceId)
                return (
                  <div
                    key={resource.resourceId}
                    data-resource-row={resource.resourceId}
                    className={cn(
                      'group cursor-grab overflow-hidden rounded-[8px] border bg-surface-light transition-colors active:cursor-grabbing',
                      picked ? 'border-indigo ring-1 ring-indigo/40' : 'border-rim hover:border-rim-active',
                    )}
                    draggable
                    onDragStart={(event) => {
                      event.dataTransfer.setData(RESOURCE_DRAG_MIME, resource.resourceId)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                  >
                    <Link
                      to={ROUTES.RESOURCE_DETAIL.replace(':id', resource.resourceId)}
                      state={{ title: resource.title }}
                      className="block"
                      onClick={(event) => {
                        if (mqMoved.current) { event.preventDefault(); mqMoved.current = false }
                      }}
                    >
                      <div className="grid h-28 place-items-center overflow-hidden bg-rice-50/40">
                        {resource.coverUrl ? (
                          <img src={resource.coverUrl} alt="" loading="lazy" className="h-full w-full object-cover" />
                        ) : (
                          <span className="font-display text-2xl text-ochre" aria-hidden>
                            {TYPE_SEAL[resource.type ?? ''] ?? '资'}
                          </span>
                        )}
                      </div>
                    </Link>
                    <div className="space-y-1 p-2">
                      <Link
                        to={ROUTES.RESOURCE_DETAIL.replace(':id', resource.resourceId)}
                        state={{ title: resource.title }}
                        className="block truncate text-xs font-medium text-text-primary group-hover:text-indigo"
                        title={resource.title}
                        onClick={(event) => {
                          if (mqMoved.current) { event.preventDefault(); mqMoved.current = false }
                        }}
                      >
                        {resource.title}
                      </Link>
                      <div className="flex items-center justify-between text-[11px] text-text-muted">
                        <span className="truncate">{resource.type ? (RESOURCE_TYPE_LABEL[resource.type] ?? resource.type) : '—'}</span>
                        {resource.downloadAvailable && (
                          <span className="flex shrink-0 items-center gap-0.5 text-jade">
                            <Download size={11} aria-hidden />
                            {resource.downloads > 0 ? resource.downloads.toLocaleString() : ''}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          ) : (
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
                <th scope="col" className="px-4 py-0 font-normal w-20">
                  <span className="sr-only">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((resource) => (
                <tr
                  key={resource.resourceId}
                  data-resource-row={resource.resourceId}
                  className={cn(
                    'group cursor-grab active:cursor-grabbing',
                    selected.has(resource.resourceId) && '[&>td]:!border-indigo/50 [&>td]:bg-indigo/[0.06]',
                  )}
                  draggable
                  onClick={(event) => {
                    // ③ 框选刚收尾：吞掉这次补发的 click，否则刚框中的行会被 toggle 掉
                    if (mqMoved.current) { event.preventDefault(); event.stopPropagation(); mqMoved.current = false; return }
                    if (event.ctrlKey || event.metaKey || event.shiftKey) {
                      event.preventDefault()
                      rowPick(resource.resourceId, true)
                    }
                  }}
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
                  <td className="border-y border-rim bg-surface-light px-4 py-3 align-middle group-hover:border-rim-active">
                    {resource.visibility && resource.visibility !== 'PUBLIC' ? (
                      <span className="inline-block whitespace-nowrap rounded-[4px] border border-rim px-1.5 py-0.5 text-[11px] text-ochre">
                        {VISIBILITY_LABEL[resource.visibility] ?? resource.visibility}
                      </span>
                    ) : (
                      <span className="text-xs text-text-muted">公开</span>
                    )}
                  </td>
                  {/* 行内操作（2026-12-26）：列表里直接给「查看」，不用先点标题再找入口。
                      下载不放这里 —— 资源下载要先 POST 换票据，票据里的 downloadUrl 才有效，
                      那是详情页的职责；列表里放一个点了没反应的下载按钮比不放更糟。 */}
                  <td className="rounded-r-[8px] border-y border-r border-rim bg-surface-light px-4 py-3 align-middle group-hover:border-rim-active">
                    <Link
                      to={ROUTES.RESOURCE_DETAIL.replace(':id', resource.resourceId)}
                      state={{ title: resource.title }}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-[6px] border border-rim px-2 py-1 text-xs text-text-secondary transition-colors hover:border-indigo hover:text-indigo"
                    >
                      查看
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
          )}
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
