/**
 * 全站搜索页
 *
 * 地址里的 `?q=` 是唯一数据源：状态全部由它派生，输入框只持有「正在敲的内容」。
 * 把关键词存进组件 state 当真相的话，刷新或从外部链接进来就丢结果、也分享不出去。
 *
 * 内容与帖子是两个互不相干的接口（/content/items 与 /community/posts），
 * 各自用一份 useRequest 管 loading / error，一边挂掉另一边照常渲染。
 *
 * 后端字段口径（2026-12-03 读 ContentModule.summaryMap 与 CommunityModule.postView 核对）：
 * · content/items 列表项是 contentId/type/slug/title/summary/coverUrl/category/tags/
 *   visibility/authorDisplayName/publishedAt/updatedAt —— **列表没有 status、body、
 *   categoryId、authorDisplayNameSnapshot**（那是后台 adminItemMap 的形状）；
 * · 帖子的 author 是快照对象、回复数是 commentCount，直接用 communityAdapters 归一。
 */
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Search as SearchIcon } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { InkStroke } from '../../components/common/InkStroke'
import { Seal } from '../../components/common/Seal'
import { useRequest } from '../../hooks/useRequest'
import { getActivities, getChangelogReleases, getContentItems } from '../../api/modules/public'
import { getPosts } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { formatMoment, textOf } from '../../components/content/format'
import { postTypeLabel, toPost, type CommunityPost } from '../community/communityAdapters'
import type { PageResult } from '../../types/api'

/** 每个分区只取前 10 条：搜索页负责「有没有」，翻页交给各栏目自己的列表页。 */
const PAGE_SIZE = 10

/** 摘要截断长度。按字符数算，不按字节，避免中文被截半个字。 */
const SUMMARY_LIMIT = 120

/** content 类型枚举 → 中文（与 AdminContentPage 的 TYPE_LABELS 同源，公开页不反向依赖后台文件）。 */
const CONTENT_TYPE_LABELS: Record<string, string> = {
  ANNOUNCEMENT: '公告',
  ARTICLE: '文章',
  PAGE: '页面',
  PHOTO: '图片',
  MEMBER_WORK: '成员作品',
  PROGRESS: '进度',
  ACHIEVEMENT: '成就',
  MILESTONE: '里程碑',
  TOPIC_ENTRY: '专题入口',
}

/** 无结果时给的可浏览栏目。只放确实存在且公开的路由，不拼不存在的目标。 */
const COLUMN_LINKS: Array<{ label: string; to: string }> = [
  { label: '公告', to: ROUTES.ANNOUNCEMENTS },
  { label: '指南', to: ROUTES.GUIDES },
  { label: '资源', to: ROUTES.RESOURCES },
  { label: '更新日志', to: ROUTES.CHANGELOG },
  { label: '活动', to: ROUTES.ACTIVITIES },
  { label: '素材库', to: ROUTES.MATERIALS },
  { label: '社区', to: ROUTES.BOARDS },
]

/** content/items 公开列表项：只声明页面要读的字段，其余原样忽略。 */
interface ContentHit {
  contentId?: string
  type?: string
  title?: string
  summary?: string
  category?: unknown
  publishedAt?: string
  updatedAt?: string
}

function clip(value: string): string {
  const text = value.replace(/\s+/g, ' ').trim()
  return text.length > SUMMARY_LIMIT ? `${text.slice(0, SUMMARY_LIMIT)}…` : text
}

/**
 * 列表页不认 keyword（公告列表按分类筛、社区帖子按板块进），所以「查看更多」只跳栏目，
 * 不在地址里塞目标页读不懂的参数。
 */
function fetchContent(term: string) {
  return getContentItems({
    keyword: term,
    page: 1,
    pageSize: PAGE_SIZE,
  }) as unknown as Promise<PageResult<ContentHit>>
}

function fetchPosts(term: string) {
  return getPosts({
    keyword: term,
    page: 1,
    pageSize: PAGE_SIZE,
  }) as unknown as Promise<PageResult<unknown>>
}

/** 活动公开列表：**没有 summary**，时间字段是 startAt（不是 startTime，见知识库字段真相卡）。 */
interface ActivityHit {
  activityId?: string
  slug?: string
  title?: string
  startAt?: string
  endAt?: string
}

interface ChangelogHit {
  releaseId?: string
  slug?: string
  versionName?: string
  title?: string
  summary?: string
  releasedAt?: string
  publishedAt?: string
}

function fetchActivities(term: string) {
  return getActivities({ keyword: term, page: 1, pageSize: PAGE_SIZE }) as unknown as Promise<PageResult<ActivityHit>>
}

function fetchChangelog(term: string) {
  return getChangelogReleases({ keyword: term, page: 1, pageSize: PAGE_SIZE }) as unknown as Promise<PageResult<ChangelogHit>>
}

export function SearchPage() {
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const q = (searchParams.get('q') ?? '').trim()

  /**
   * 输入框草稿。URL 变了（后退、外链、页内跳转）就得跟上，
   * 用「渲染期间派生 state」而不是 effect：首帧就是新值，也不会触发 set-state-in-effect。
   */
  const [draft, setDraft] = useState(q)
  const [draftOf, setDraftOf] = useState(q)
  if (draftOf !== q) {
    setDraftOf(q)
    setDraft(q)
  }

  const content = useRequest<PageResult<ContentHit>>()
  const posts = useRequest<PageResult<unknown>>()
  const activities = useRequest<PageResult<ActivityHit>>()
  const changelog = useRequest<PageResult<ChangelogHit>>()
  const { run: runContent } = content
  const { run: runPosts } = posts
  const { run: runActivities } = activities
  const { run: runChangelog } = changelog

  useEffect(() => {
    // 没关键词就不发请求：既省一次往返，也避免把「空搜索」显示成「无结果」。
    if (!q) return
    runContent(() => fetchContent(q))
    runPosts(() => fetchPosts(q))
    runActivities(() => fetchActivities(q))
    runChangelog(() => fetchChangelog(q))
  }, [q, runContent, runPosts, runActivities, runChangelog])

  /** 回车 / 点搜索都走这里：改地址而不是改 state，刷新和分享才有意义。 */
  const submit = () => {
    const term = draft.trim()
    navigate(term ? `${ROUTES.SEARCH}?q=${encodeURIComponent(term)}` : ROUTES.SEARCH, { replace: true })
  }

  const contentItems = content.data?.items ?? []
  const contentTotal = content.data?.total ?? 0

  const postItems = useMemo(
    () =>
      (posts.data?.items ?? [])
        .map(toPost)
        .filter((post): post is CommunityPost => post !== null),
    [posts.data],
  )
  const postsTotal = posts.data?.total ?? 0

  const activityItems = activities.data?.items ?? []
  const activityTotal = activities.data?.total ?? 0
  const changelogItems = changelog.data?.items ?? []
  const changelogTotal = changelog.data?.total ?? 0

  const sources = [content, posts, activities, changelog]
  /** 全部分区都还没回来的首次加载；只有这时用整块加载态，避免它和分区占位叠着显示。 */
  const initialLoading = sources.every((source) => source.loading)
  const finished = sources.every((source) => !source.loading)
  /** 所有分区都确实查完、都没报错、都为 0 —— 才叫「无结果」；任一分区失败不冒充空。 */
  const noResults =
    finished &&
    sources.every((source) => !source.error) &&
    contentTotal === 0 &&
    postsTotal === 0 &&
    activityTotal === 0 &&
    changelogTotal === 0

  const retryContent = () => runContent(() => fetchContent(q))
  const retryPosts = () => runPosts(() => fetchPosts(q))
  const retryActivities = () => runActivities(() => fetchActivities(q))
  const retryChangelog = () => runChangelog(() => fetchChangelog(q))

  return (
    <PageLayout variant="public">
      <div className="mx-auto max-w-3xl">
        <header className="mb-6">
          <p className="font-display text-[11px] tracking-[0.4em] text-text-muted">SEARCH</p>
          <h1 className="mt-2 flex items-center gap-2 font-display text-2xl text-indigo">
            <Seal text="索" />
            全站搜索
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-text-secondary">
            检索站内内容、社区帖子、活动与更新日志，标题或正文命中即会列出。资源与素材库体量大，请从对应栏目浏览。
          </p>
          <InkStroke className="mt-5" />
        </header>

        <form
          role="search"
          onSubmit={(event) => {
            event.preventDefault()
            submit()
          }}
          className="mb-6 flex items-stretch gap-2"
        >
          <div className="relative flex-1">
            <SearchIcon
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              aria-label="搜索关键词"
              placeholder="输入关键词，回车搜索"
              className="h-11 w-full rounded-lg border border-rim bg-surface pl-9 pr-3 text-sm text-text-primary
                placeholder:text-text-muted focus:outline-none focus-visible:ring-1 focus-visible:ring-ochre/60"
            />
          </div>
          <button type="submit" className="btn-ink h-11 shrink-0 px-5 text-sm">
            搜索
          </button>
        </form>

        {/* 未输入：给搜索建议 + 可浏览栏目，不伪造「热门搜索」这类数据。 */}
        {!q && (
          <div className="panel-ink p-6">
            <h2 className="font-display text-base text-text-primary">输入关键词开始搜索</h2>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              搜索覆盖站内公开内容与社区帖子。未命中时可以换一个更短的关键词，或按栏目浏览。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {COLUMN_LINKS.map((item) => (
                <Link key={item.to} to={item.to} className="chip-ink">
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* 搜索中：两个接口都还在路上时才显示，避免有结果了还挂着「正在检索」。 */}
        {q && initialLoading && (
          <LoadingState text={`正在检索「${q}」`} />
        )}

        {/* 无结果：两边都查完且都为空。 */}
        {q && noResults && (
          <div className="panel-ink p-6">
            <h2 className="font-display text-base text-text-primary">没有找到与「{q}」相关的内容</h2>
            <p className="mt-2 text-sm leading-relaxed text-text-secondary">
              可以换一个关键词，或按栏目浏览站点内容。
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {COLUMN_LINKS.map((item) => (
                <Link key={item.to} to={item.to} className="chip-ink">
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        )}

        {q && !initialLoading && !noResults && (
          <div className="space-y-8">
            {/* ── 站内内容 ── */}
            <section aria-labelledby="search-content-heading">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rim pb-2">
                <h2 id="search-content-heading" className="font-display text-base text-text-primary">
                  站内内容
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  {!content.loading && !content.error && (
                    <span className={contentTotal > 0 ? 'text-jade' : 'text-text-muted'}>
                      共 {contentTotal} 条
                    </span>
                  )}
                  {!content.loading && !content.error && contentTotal > contentItems.length && (
                    <Link to={ROUTES.ANNOUNCEMENTS} className="text-ochre hover:text-indigo transition-colors">
                      查看更多
                    </Link>
                  )}
                </div>
              </div>

              {content.loading && <p className="text-sm text-text-muted">正在检索内容……</p>}

              {!content.loading && content.error && (
                <ErrorState message="站内内容检索失败" onRetry={retryContent} />
              )}

              {!content.loading && !content.error && contentItems.length === 0 && (
                <p className="text-sm text-text-muted">没有匹配的站内内容。</p>
              )}

              {!content.loading && !content.error && contentItems.length > 0 && (
                <ol className="space-y-3">
                  {contentItems.map((item) => {
                    const contentId = textOf(item.contentId)
                    if (!contentId) return null
                    const type = textOf(item.type)
                    const summary = textOf(item.summary)
                    const stamp = formatMoment(item.updatedAt || item.publishedAt)
                    return (
                      <li key={contentId}>
                        {/* content 列表没有独立详情路由，本站唯一的内容详情页是 /announcements/:contentId，
                            它按 contentId 直接读 /content/items/{id}，各类内容都能渲染。 */}
                        <Link
                          to={`${ROUTES.ANNOUNCEMENTS}/${contentId}`}
                          className="group block panel-ink p-4 transition-colors hover:border-indigo focus:outline-none
                            focus-visible:ring-1 focus-visible:ring-ochre/60"
                        >
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            {type && (
                              <span className="shrink-0 text-xs text-ochre">
                                {CONTENT_TYPE_LABELS[type] ?? type}
                              </span>
                            )}
                            <h3 className="font-display text-base text-text-primary transition-colors group-hover:text-indigo">
                              {textOf(item.title) || '无标题'}
                            </h3>
                          </div>
                          {summary && (
                            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{clip(summary)}</p>
                          )}
                          {stamp && <p className="mt-2 text-xs text-text-muted">更新于 {stamp}</p>}
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>

            {/* ── 社区帖子 ── */}
            <section aria-labelledby="search-posts-heading">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rim pb-2">
                <h2 id="search-posts-heading" className="font-display text-base text-text-primary">
                  社区帖子
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  {!posts.loading && !posts.error && (
                    <span className={postsTotal > 0 ? 'text-jade' : 'text-text-muted'}>
                      共 {postsTotal} 条
                    </span>
                  )}
                  {!posts.loading && !posts.error && postsTotal > postItems.length && (
                    <Link to={ROUTES.BOARDS} className="text-ochre hover:text-indigo transition-colors">
                      查看更多
                    </Link>
                  )}
                </div>
              </div>

              {posts.loading && <p className="text-sm text-text-muted">正在检索帖子……</p>}

              {!posts.loading && posts.error && (
                <ErrorState message="社区帖子检索失败" onRetry={retryPosts} />
              )}

              {!posts.loading && !posts.error && postItems.length === 0 && (
                <p className="text-sm text-text-muted">没有匹配的社区帖子。</p>
              )}

              {!posts.loading && !posts.error && postItems.length > 0 && (
                <ol className="space-y-3">
                  {postItems.map((post) => {
                    const typeLabel = postTypeLabel(post.type)
                    const summary = textOf(post.summary)
                    const stamp = formatMoment(post.createdAt)
                    return (
                      <li key={post.postId}>
                        <Link
                          to={ROUTES.POST.replace(':postId', post.postId)}
                          className="group block panel-ink p-4 transition-colors hover:border-indigo focus:outline-none
                            focus-visible:ring-1 focus-visible:ring-ochre/60"
                        >
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            {typeLabel && <span className="shrink-0 text-xs text-ochre">{typeLabel}</span>}
                            <h3 className="font-display text-base text-text-primary transition-colors group-hover:text-indigo">
                              {post.title}
                            </h3>
                          </div>
                          {summary && (
                            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{clip(summary)}</p>
                          )}
                          {stamp && <p className="mt-2 text-xs text-text-muted">{stamp}</p>}
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>

            {/* ── 活动 ── */}
            <section aria-labelledby="search-activity-heading">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rim pb-2">
                <h2 id="search-activity-heading" className="font-display text-base text-text-primary">
                  活动
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  {!activities.loading && !activities.error && (
                    <span className={activityTotal > 0 ? 'text-jade' : 'text-text-muted'}>
                      共 {activityTotal} 条
                    </span>
                  )}
                  {!activities.loading && !activities.error && activityTotal > activityItems.length && (
                    <Link to={ROUTES.ACTIVITIES} className="text-ochre hover:text-indigo transition-colors">
                      查看更多
                    </Link>
                  )}
                </div>
              </div>

              {activities.loading && <p className="text-sm text-text-muted">正在检索活动……</p>}

              {!activities.loading && activities.error && (
                <ErrorState message="活动检索失败" onRetry={retryActivities} />
              )}

              {!activities.loading && !activities.error && activityItems.length === 0 && (
                <p className="text-sm text-text-muted">没有匹配的活动。</p>
              )}

              {!activities.loading && !activities.error && activityItems.length > 0 && (
                <ol className="space-y-3">
                  {activityItems.map((item) => {
                    const key = textOf(item.activityId) || textOf(item.slug)
                    if (!key) return null
                    const start = formatMoment(item.startAt)
                    return (
                      <li key={key}>
                        <Link
                          to={ROUTES.ACTIVITY_DETAIL.replace(':id', textOf(item.slug) || key)}
                          className="group block panel-ink p-4 transition-colors hover:border-indigo focus:outline-none
                            focus-visible:ring-1 focus-visible:ring-ochre/60"
                        >
                          <h3 className="font-display text-base text-text-primary transition-colors group-hover:text-indigo">
                            {textOf(item.title) || '未命名活动'}
                          </h3>
                          {start && <p className="mt-2 text-xs text-text-muted">开始于 {start}</p>}
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>

            {/* ── 更新日志 ── */}
            <section aria-labelledby="search-changelog-heading">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-rim pb-2">
                <h2 id="search-changelog-heading" className="font-display text-base text-text-primary">
                  更新日志
                </h2>
                <div className="flex items-center gap-3 text-xs">
                  {!changelog.loading && !changelog.error && (
                    <span className={changelogTotal > 0 ? 'text-jade' : 'text-text-muted'}>
                      共 {changelogTotal} 条
                    </span>
                  )}
                  {!changelog.loading && !changelog.error && changelogTotal > changelogItems.length && (
                    <Link to={ROUTES.CHANGELOG} className="text-ochre hover:text-indigo transition-colors">
                      查看更多
                    </Link>
                  )}
                </div>
              </div>

              {changelog.loading && <p className="text-sm text-text-muted">正在检索更新日志……</p>}

              {!changelog.loading && changelog.error && (
                <ErrorState message="更新日志检索失败" onRetry={retryChangelog} />
              )}

              {!changelog.loading && !changelog.error && changelogItems.length === 0 && (
                <p className="text-sm text-text-muted">没有匹配的更新日志。</p>
              )}

              {!changelog.loading && !changelog.error && changelogItems.length > 0 && (
                <ol className="space-y-3">
                  {changelogItems.map((item) => {
                    const key = textOf(item.releaseId) || textOf(item.slug)
                    if (!key) return null
                    const version = textOf(item.versionName)
                    const summary = textOf(item.summary)
                    const stamp = formatMoment(item.releasedAt || item.publishedAt)
                    return (
                      <li key={key}>
                        <Link
                          to={ROUTES.CHANGELOG_DETAIL.replace(':id', textOf(item.slug) || key)}
                          className="group block panel-ink p-4 transition-colors hover:border-indigo focus:outline-none
                            focus-visible:ring-1 focus-visible:ring-ochre/60"
                        >
                          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            {version && <span className="shrink-0 text-xs text-ochre">{version}</span>}
                            <h3 className="font-display text-base text-text-primary transition-colors group-hover:text-indigo">
                              {textOf(item.title) || '无标题'}
                            </h3>
                          </div>
                          {summary && (
                            <p className="mt-1.5 text-sm leading-relaxed text-text-secondary">{clip(summary)}</p>
                          )}
                          {stamp && <p className="mt-2 text-xs text-text-muted">{stamp}</p>}
                        </Link>
                      </li>
                    )
                  })}
                </ol>
              )}
            </section>
          </div>
        )}
      </div>
    </PageLayout>
  )
}
