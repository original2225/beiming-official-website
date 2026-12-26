/**
 * OneDrive 盘位浏览页 — 云盘文件树里的一块「盘」。
 *
 * 为什么单独一页而不是塞进 ResourceListPage：盘位条目没有 resourceId，数据源也不同
 * （实时向 rclone 查外部盘 vs 查本地 resource_items）。混在一页会出现「同一个表格里
 * 一半能进详情页一半不能」。所以资源库左栏单开一个入口，两边各管各的。
 *
 * 路径走 `?path=` 而不是组件 state：云盘的目录要能刷新保持、能后退、能把链接发给别人。
 *
 * 下载直接给 `<a href={contentUrl}>`：那条链接支持 Range，视频能拖进度、大文件不占内存。
 * 不走 fetch 拿 blob —— 那会把整个文件读进浏览器内存。
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowDownWideNarrow, ChevronRight, Download, Eye, File as FileIcon, FileText, Film, Folder,
  Image as ImageIcon, Info, Loader2, Lock, RefreshCw, Grid2X2, List, Music, Search, TriangleAlert, X,
} from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LibraryShell } from '../../components/library/LibraryShell'
import {
  contentUrl, getQuota, listEntries, listMounts,
  type DriveEntry, type DriveEntryPage, type DriveMount, type DriveQuota, type DriveSortKey,
} from '../../api/modules/driveMount'
import { ApiError } from '../../types/api'
import { ROUTES } from '../../constants/routes'
import { readFlag, writeFlag } from '../../utils/persistedFlag'
import { cn } from '../../utils/cn'

/** 视图偏好落盘：和左栏折叠同一理由，属于「我这台机器怎么用」。
 *  persistedFlag 只存布尔（'1'/'0'），所以这里存「是否宫格」，别塞 'grid' 字符串改签名。 */
const VIEW_KEY = 'library_drive_grid'

const SORT_LABEL: Record<DriveSortKey, string> = {
  name_asc: '名称 升序',
  name_desc: '名称 降序',
  size_asc: '大小 从小到大',
  size_desc: '大小 从大到小',
  modified_asc: '时间 最早在前',
  modified_desc: '时间 最新在前',
}

/** 字节数转人话。盘位里会有 2GB 的相机导入，别显示成 2002570577。 */
function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return '—'
  if (bytes < 1024) return `${bytes} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = bytes / 1024
  let index = 0
  while (value >= 1024 && index < units.length - 1) {
    value /= 1024
    index++
  }
  return `${value >= 10 ? value.toFixed(0) : value.toFixed(1)} ${units[index]}`
}

function formatTime(iso: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** 按 MIME / 扩展名挑图标。盘位里 PDF、视频、图片都可能有，一眼能分开就不用逐行读名字。 */
function entryIcon(entry: DriveEntry) {
  if (entry.unsupported) return Lock
  if (entry.isDir) return Folder
  const mime = entry.mimeType ?? ''
  if (mime.startsWith('image/')) return ImageIcon
  if (mime.startsWith('video/')) return Film
  if (mime.startsWith('audio/')) return Music
  if (mime.includes('pdf') || mime.startsWith('text/')) return FileText
  return FileIcon
}

/** 图片类才内联预览；其它一律走下载，别在列表里塞播放器。 */
function isPreviewableImage(entry: DriveEntry) {
  return !entry.isDir && (entry.mimeType ?? '').startsWith('image/')
}

/**
 * 能不能把 content 直链交给浏览器原生请求（`<img src>` / `<a download>`）。
 *
 * 只有 PUBLIC 盘位可以。content 端点只认 Authorization 头，而 `<img>`、`<a download>`
 * 带不上自定义请求头 —— 对 AUTHENTICATED / MEMBER_ONLY 盘位这样用，结果是图片裂开、
 * 下载拿到 401，而且**界面完全感知不到**（原生请求失败不会走到我们的 catch）。
 * 与其留一个点了没反应的按钮，不如按可见性显式降级。
 */
function canUseDirectLink(mount: DriveMount | null) {
  return mount?.visibility === 'PUBLIC'
}

export function DriveMountPage() {
  const [params, setParams] = useSearchParams()
  const mountId = params.get('mount') ?? 'onedrive'
  const path = params.get('path') ?? ''
  const sort = (params.get('sort') as DriveSortKey) ?? 'name_asc'
  const [view, setView] = useState<'list' | 'grid'>(() => (readFlag(VIEW_KEY, false) ? 'grid' : 'list'))
  /** 缩略图加载失败的 path 集合。盘位图片是从远端实时拉的，挂了就退回图标，别留一个碎图。 */
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(() => new Set())

  const [mounts, setMounts] = useState<DriveMount[] | null>(null)
  const [mountError, setMountError] = useState<string | null>(null)
  const [page, setPage] = useState<DriveEntryPage | null>(null)
  const [quota, setQuota] = useState<DriveQuota | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  /** 点了「刷新目录」/「重试」就 +1，并且**这一次**请求带 refresh=true 强制回源。
   *  为什么不能靠 tick>0 一直强制：那样点过一次刷新之后，后面每次进目录、换排序都会
   *  绕过服务端 30 秒短期缓存，等于把缓存废掉。所以用 ref 只标记「这一次」是强制回源。 */
  const [reloadTick, setReloadTick] = useState(0)
  const forceRef = useRef(false)
  /** 当前目录内的即时筛选（2026-12-26）。做的是**本页过滤**不是全盘搜索：
   *  盘位列目录是一次远程往返，全盘搜索要递归遍历整棵树，几万文件会把 rclone
   *  拖到超时；而「在这个文件夹里找东西」是绝大多数实际用法。 */
  const [keyword, setKeyword] = useState('')
  /** 打开预览/详情的条目。null = 都没打开。 */
  const [preview, setPreview] = useState<DriveEntry | null>(null)

  // 盘位列表只在挂载时取一次；失败就给一句人话，不要把后端错误码抛给用户看。
  useEffect(() => {
    let alive = true
    listMounts()
      .then((data) => {
        if (!alive) return
        setMounts(data.items)
        setMountError(null)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setMountError(err instanceof ApiError ? err.message : '盘位列表加载失败')
      })
    return () => {
      alive = false
    }
  }, [])

  useEffect(() => {
    let alive = true
    setLoading(true)
    setError(null)
    // 只有「用户显式点了刷新」这一次才带 refresh=true；进目录、换排序、首次加载允许命中缓存。
    const forceRefresh = forceRef.current
    forceRef.current = false
    Promise.all([
      listEntries(mountId, path, sort, forceRefresh),
      // 配额拿不到不该拦住目录浏览 —— 单独 catch，单独降级。刷新时配额也强制回源。
      getQuota(mountId, forceRefresh).catch(() => null),
    ])
      .then(([entryPage, quotaData]) => {
        if (!alive) return
        setPage(entryPage)
        setQuota(quotaData)
      })
      .catch((err: unknown) => {
        if (!alive) return
        setPage(null)
        if (err instanceof ApiError) {
          // 46832 = 上游凭据失效，人话是「授权过期，要让管理员重新授权」，不是「网络错误」
          if (err.code === 46832) setError('OneDrive 授权已失效，需要重新授权后才能浏览')
          else if (err.code === 43802) setError('这个目录不存在了，可能已在 OneDrive 上被删除或改名')
          else if (err.code === 46830 || err.code === 46831) setError('连不上 OneDrive，稍后再试')
          else setError(err.message)
        } else {
          setError('目录加载失败')
        }
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [mountId, path, sort, reloadTick])

  const currentMount = useMemo(() => mounts?.find((m) => m.mountId === mountId) ?? null, [mounts, mountId])

  /** 面包屑：根 + 每一层。点任意一层跳回该层。 */
  const crumbs = useMemo(() => {
    const segments = path.split('/').filter(Boolean)
    return segments.map((name, index) => ({
      name,
      path: segments.slice(0, index + 1).join('/'),
    }))
  }, [path])

  const navigateTo = useCallback(
    (nextPath: string, nextSort = sort) => {
      const next = new URLSearchParams(params)
      if (nextPath) next.set('path', nextPath)
      else next.delete('path')
      next.set('sort', nextSort)
      setParams(next, { replace: false })
    },
    [params, setParams, sort],
  )

  const toggleView = () => {
    const next = view === 'list' ? 'grid' : 'list'
    setView(next)
    writeFlag(VIEW_KEY, next === 'grid')
  }

  const entries = page?.entries ?? []
  const directLinkOk = canUseDirectLink(currentMount)

  /** 按关键词过滤当前目录。大小写不敏感；空关键词不改变列表。 */
  const visibleEntries = useMemo(() => {
    const needle = keyword.trim().toLowerCase()
    if (!needle) return entries
    return entries.filter((entry) => entry.name.toLowerCase().includes(needle))
  }, [entries, keyword])

  const rowAction = (entry: DriveEntry) => {
    if (entry.unsupported) return null
    if (entry.isDir) {
      return (
        <button
          type="button"
          onClick={() => navigateTo(entry.path)}
          className="rounded-[6px] border border-rim px-2 py-1 text-xs text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
        >
          打开
        </button>
      )
    }
    if (!directLinkOk) {
      // 非公开盘位：直链带不上 Authorization 头（见 canUseDirectLink），
      // 与其放一个点了 401 的下载键，不如直接说清楚为什么不能下。
      return (
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPreview(entry)}
            className="rounded-[6px] border border-rim px-2 py-1 text-xs text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
          >
            详情
          </button>
          <span className="text-[11px] text-text-muted" title="该盘位不公开，直链下载带不上认证头">
            需登录下载
          </span>
        </div>
      )
    }
    return (
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setPreview(entry)}
          className="inline-flex items-center gap-1 rounded-[6px] border border-rim px-2 py-1 text-xs text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
        >
          <Eye size={13} /> 预览
        </button>
        <a
          href={contentUrl(mountId, entry.path)}
          download={entry.name}
          className="inline-flex items-center gap-1 rounded-[6px] border border-rim px-2 py-1 text-xs text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
        >
          <Download size={13} /> 下载
        </a>
      </div>
    )
  }

  const bar = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <nav aria-label="OneDrive 路径" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
        <button
          type="button"
          onClick={() => navigateTo('')}
          className={cn(
            'rounded-[5px] px-1.5 py-0.5 transition-colors hover:text-indigo',
            path ? 'text-text-muted' : 'font-medium text-text-primary',
          )}
        >
          {currentMount?.label ?? 'OneDrive'}
        </button>
        {crumbs.map((crumb, index) => (
          <span key={crumb.path} className="flex min-w-0 items-center gap-1">
            <ChevronRight size={13} className="shrink-0 text-text-muted/50" aria-hidden />
            <button
              type="button"
              onClick={() => navigateTo(crumb.path)}
              className={cn(
                'max-w-[220px] truncate rounded-[5px] px-1.5 py-0.5 transition-colors hover:text-indigo',
                index === crumbs.length - 1 ? 'font-medium text-text-primary' : 'text-text-muted',
              )}
            >
              {crumb.name}
            </button>
          </span>
        ))}
      </nav>
      <div className="flex shrink-0 items-center gap-2">
        {/* 当前目录筛选。只有两个以上条目时才出 —— 一个文件还搜什么 */}
        {entries.length > 1 && (
          <label className="relative flex items-center">
            <Search size={13} className="absolute left-2 text-text-muted" aria-hidden />
            <input
              type="search"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder={`在「${path ? crumbs[crumbs.length - 1]?.name ?? '' : (currentMount?.label ?? 'OneDrive')}」内筛选`}
              aria-label="筛选当前文件夹"
              className="w-44 rounded-[6px] border border-rim bg-surface-light py-1 pl-7 pr-6 text-xs text-text-primary placeholder:text-text-muted focus:border-rim-active focus:outline-none"
            />
            {keyword && (
              <button
                type="button"
                onClick={() => setKeyword('')}
                aria-label="清除筛选"
                className="absolute right-1.5 text-text-muted hover:text-text-primary"
              >
                <X size={12} />
              </button>
            )}
          </label>
        )}
        <label className="flex items-center gap-1.5 text-xs text-text-muted">
          <ArrowDownWideNarrow size={14} aria-hidden />
          <select
            value={sort}
            onChange={(event) => navigateTo(path, event.target.value as DriveSortKey)}
            className="rounded-[6px] border border-rim bg-surface-light px-1.5 py-1 text-xs text-text-primary"
          >
            {(Object.keys(SORT_LABEL) as DriveSortKey[]).map((key) => (
              <option key={key} value={key}>{SORT_LABEL[key]}</option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={toggleView}
          aria-label={view === 'list' ? '切换为宫格视图' : '切换为列表视图'}
          className="grid h-7 w-7 place-items-center rounded-[6px] border border-rim text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
        >
          {view === 'list' ? <Grid2X2 size={14} /> : <List size={14} />}
        </button>
        <button
          type="button"
          onClick={() => {
            forceRef.current = true
            setReloadTick((n) => n + 1)
          }}
          aria-label="刷新目录"
          className="grid h-7 w-7 place-items-center rounded-[6px] border border-rim text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : undefined} />
        </button>
      </div>
    </div>
  )

  const actions = (
    <>
      {quota && quota.totalBytes !== null && (
        <span className="text-xs text-text-muted">
          已用 {formatBytes(quota.usedBytes)} / {formatBytes(quota.totalBytes)}
        </span>
      )}
      {currentMount?.status === 'UNAVAILABLE' && (
        <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/40 px-2 py-0.5 text-xs text-amber-600">
          <TriangleAlert size={12} /> 暂不可用
        </span>
      )}
    </>
  )

  return (
    <PageLayout variant="public">
      <LibraryShell trail={['资源库', currentMount?.label ?? 'OneDrive']} bar={bar} actions={actions}>
        {mountError && (
          <div className="rounded-md border border-amber-500/40 bg-amber-500/5 px-4 py-3 text-sm text-amber-700">
            {mountError}
          </div>
        )}

        {!mountError && loading && (
          <div className="flex items-center gap-2 px-1 py-10 text-sm text-text-muted">
            <Loader2 size={16} className="animate-spin" /> 正在从 OneDrive 读取目录…
          </div>
        )}

        {!mountError && !loading && error && (
          <div className="flex flex-col items-start gap-2 rounded-md border border-rim px-4 py-6 text-sm">
            <span className="text-text-primary">{error}</span>
            <button
              type="button"
              onClick={() => {
            forceRef.current = true
            setReloadTick((n) => n + 1)
          }}
              className="rounded-[6px] border border-rim px-2.5 py-1 text-xs text-text-secondary hover:border-rim-active hover:text-text-primary"
            >
              重试
            </button>
          </div>
        )}

        {!mountError && !loading && !error && entries.length === 0 && (
          <div className="py-12 text-center text-sm text-text-muted">这个文件夹是空的</div>
        )}

        {/* 搜索无结果单独一句：和「文件夹本来就是空的」不是一回事，别让人以为文件没了 */}
        {!mountError && !loading && !error && entries.length > 0 && visibleEntries.length === 0 && (
          <div className="py-10 text-center text-sm text-text-muted">
            当前文件夹里没有匹配「{keyword.trim()}」的文件
          </div>
        )}

        {!mountError && !loading && !error && entries.length > 0 && view === 'list' && (
          <table className="w-full table-auto border-collapse text-sm">
            <thead>
              <tr className="border-b border-rim text-left text-xs text-text-muted">
                <th className="py-2 pr-3 font-medium">名称</th>
                <th className="w-28 py-2 pr-3 font-medium">大小</th>
                <th className="w-40 py-2 pr-3 font-medium">修改时间</th>
                <th className="w-24 py-2 font-medium">操作</th>
              </tr>
            </thead>
            <tbody>
              {visibleEntries.map((entry) => {
                const Icon = entryIcon(entry)
                return (
                  <tr key={entry.path} className="group border-b border-rim/60 transition-colors hover:bg-surface-light">
                    <td className="min-w-0 py-2 pr-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <Icon size={16} className={cn('shrink-0', entry.isDir ? 'text-indigo' : 'text-text-muted')} aria-hidden />
                        {entry.isDir && !entry.unsupported ? (
                          <button
                            type="button"
                            onClick={() => navigateTo(entry.path)}
                            className="truncate text-left text-text-primary hover:text-indigo"
                          >
                            {entry.name}
                          </button>
                        ) : (
                          <span className={cn('truncate', entry.unsupported ? 'text-text-muted' : 'text-text-primary')}>
                            {entry.name}
                          </span>
                        )}
                        {entry.unsupported && (
                          <span className="shrink-0 rounded-full border border-rim px-1.5 py-0.5 text-[11px] text-text-muted">
                            不支持浏览
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2 pr-3 text-xs text-text-muted">
                      {entry.isDir ? '—' : formatBytes(entry.sizeBytes)}
                    </td>
                    <td className="py-2 pr-3 text-xs text-text-muted">{formatTime(entry.modifiedAt)}</td>
                    <td className="py-2">{rowAction(entry)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}

        {!mountError && !loading && !error && entries.length > 0 && view === 'grid' && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {visibleEntries.map((entry) => {
              const Icon = entryIcon(entry)
              return (
                <div
                  key={entry.path}
                  className="group overflow-hidden rounded-[8px] border border-rim bg-surface-light transition-colors hover:border-rim-active"
                >
                  <div className="grid h-28 place-items-center bg-surface-dark/5">
                    {isPreviewableImage(entry) && directLinkOk && !brokenThumbs.has(entry.path) ? (
                      <img
                        src={contentUrl(mountId, entry.path)}
                        alt={entry.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={() => setBrokenThumbs((prev) => new Set(prev).add(entry.path))}
                      />
                    ) : (
                      <Icon size={30} className={entry.isDir ? 'text-indigo' : 'text-text-muted'} aria-hidden />
                    )}
                  </div>
                  <div className="space-y-1 p-2">
                    <div className="flex min-w-0 items-center gap-1">
                      {entry.isDir && !entry.unsupported ? (
                        <button
                          type="button"
                          onClick={() => navigateTo(entry.path)}
                          className="truncate text-left text-xs text-text-primary hover:text-indigo"
                          title={entry.name}
                        >
                          {entry.name}
                        </button>
                      ) : (
                        <span className="truncate text-xs text-text-primary" title={entry.name}>{entry.name}</span>
                      )}
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-text-muted">
                      <span>{entry.isDir ? (entry.unsupported ? '不支持' : '文件夹') : formatBytes(entry.sizeBytes)}</span>
                      {!entry.isDir && !entry.unsupported && (
                        <a href={contentUrl(mountId, entry.path)} download={entry.name} className="hover:text-indigo" aria-label={`下载 ${entry.name}`}>
                          <Download size={13} />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* 预览/详情（2026-12-26）。云盘里点一下看得到东西是基本手感。
            只做「看得见的」：图片直接看、音视频给原生播放器、文本给一个「在新窗口打开」——
            不在这里做文本内联渲染，因为那要先把整份文件读进内存，而盘位大文件很常见。
            所有媒体都走 contentUrl 直链，因此和缩略图同一条限制：只对 PUBLIC 盘位有效。 */}
        {preview && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-6"
            role="dialog"
            aria-modal="true"
            aria-label={`${preview.name} 预览`}
            onClick={() => setPreview(null)}
          >
            <div
              className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-[10px] border border-rim bg-surface-light shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3 border-b border-rim px-4 py-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-text-primary" title={preview.name}>{preview.name}</p>
                  <p className="mt-0.5 truncate text-xs text-text-muted" title={preview.path}>{preview.path}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  aria-label="关闭预览"
                  className="shrink-0 rounded-[6px] border border-rim p-1 text-text-secondary transition-colors hover:border-rim-active hover:text-text-primary"
                >
                  <X size={14} />
                </button>
              </div>

              <div className="min-h-0 flex-1 overflow-auto bg-surface-dark/5">
                {!directLinkOk ? (
                  <div className="flex flex-col items-center gap-2 px-6 py-12 text-center text-sm text-text-muted">
                    <Info size={20} aria-hidden />
                    <span>这块盘不公开，预览需要带认证，浏览器原生请求带不上。</span>
                    <span className="text-xs">把它设成公开盘位后才能直接预览。</span>
                  </div>
                ) : isPreviewableImage(preview) ? (
                  <img
                    src={contentUrl(mountId, preview.path)}
                    alt={preview.name}
                    className="mx-auto max-h-[60vh] w-auto object-contain"
                  />
                ) : (preview.mimeType ?? '').startsWith('video/') ? (
                  <video src={contentUrl(mountId, preview.path)} controls className="mx-auto max-h-[60vh] w-full" />
                ) : (preview.mimeType ?? '').startsWith('audio/') ? (
                  <div className="px-6 py-12">
                    <audio src={contentUrl(mountId, preview.path)} controls className="w-full" />
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-3 px-6 py-12 text-center text-sm text-text-muted">
                    <FileIcon size={22} aria-hidden />
                    <span>这类文件不在这里预览</span>
                    <a
                      href={contentUrl(mountId, preview.path)}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-[6px] border border-rim px-2.5 py-1 text-xs text-text-secondary hover:border-rim-active hover:text-text-primary"
                    >
                      在新窗口打开
                    </a>
                  </div>
                )}
              </div>

              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 border-t border-rim px-4 py-3 text-xs">
                <div className="flex gap-2">
                  <dt className="shrink-0 text-text-muted">类型</dt>
                  <dd className="min-w-0 truncate text-text-primary">
                    {preview.isDir ? '文件夹' : (preview.mimeType ?? '未知')}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="shrink-0 text-text-muted">大小</dt>
                  <dd className="text-text-primary">
                    {preview.isDir ? '—' : formatBytes(preview.sizeBytes)}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="shrink-0 text-text-muted">修改时间</dt>
                  <dd className="text-text-primary">{formatTime(preview.modifiedAt)}</dd>
                </div>
                <div className="flex gap-2">
                  <dt className="shrink-0 text-text-muted">位置</dt>
                  <dd className="min-w-0 truncate text-text-primary" title={currentMount?.label}>
                    {currentMount?.label ?? 'OneDrive'}
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        )}

        {/* 底部说明：告诉人这块盘是只读的，别在这里找上传按钮 */}
        <p className="mt-4 text-xs text-text-muted">
          这块盘只读浏览与下载。要登记成资源条目请去 <Link to={ROUTES.RESOURCES} className="text-indigo hover:underline">资源库</Link>。
        </p>
      </LibraryShell>
    </PageLayout>
  )
}
