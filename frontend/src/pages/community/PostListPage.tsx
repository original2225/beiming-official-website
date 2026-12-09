/**
 * 板块帖子列表
 *
 * 排序/筛选全部走后端 `GET /community/posts` 真正支持的参数
 * （`createdAt_desc` / `likeCount_desc` / `viewCount_desc` / `lastCommentAt_desc`，
 * 外加 `type` 七种帖子类型、`keyword` 标题+正文检索、`tag`、`boardId`），
 * 不在前端二次过滤 —— 那样只能筛当前这一页，翻页就露馅。
 *
 * 置顶分组依赖帖子响应里的置顶标记；后端当前没有该字段，分组只在数据
 * 显式带 pinned=true 时出现，不自行推断。
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Bookmark, ChevronLeft, Edit3, Eye, MessageSquare, Pin, Search, ThumbsUp, X } from 'lucide-react'
import { BackNav } from '../../components/content/BackNav'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Pagination } from '../../components/data-display/Pagination'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { InkBanner } from '../../components/community/InkBanner'
import { TagChip } from '../../components/community/TagChip'
import { PendingReviewStrip } from '../../components/community/PendingReviewStrip'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { usePostContextActions } from '../../hooks/usePostContextActions'
import { getBoard, getPosts } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import type { PageResult } from '../../types/api'
import {
  toBoardDetail,
  toPost,
  postTypeLabel,
  type CommunityBoardDetail,
  type CommunityPost,
} from './communityAdapters'
import { RevealOnScroll } from '../../lib/scrollMotion'

type SortMode = 'latest' | 'hot' | 'viewed' | 'discussed'

const SORT_LABELS: Record<SortMode, string> = {
  latest: '最新',
  hot: '最热',
  viewed: '最多浏览',
  discussed: '最近回复',
}

const API_SORT: Record<SortMode, string> = {
  latest: 'createdAt_desc',
  hot: 'likeCount_desc',
  viewed: 'viewCount_desc',
  discussed: 'lastCommentAt_desc',
}

/** 后端 POST_TYPES 的七种类型；key 与 api 参数一致，value 是中文标签。 */
const TYPE_FILTERS: { key: string; label: string }[] = [
  { key: 'DISCUSSION', label: '讨论' },
  { key: 'QUESTION', label: '问答' },
  { key: 'GUIDE', label: '攻略' },
  { key: 'SHOWCASE', label: '展示' },
  { key: 'SUGGESTION', label: '建议' },
  { key: 'ANNOUNCEMENT_DISCUSSION', label: '公告讨论' },
  { key: 'RESOURCE_DISCUSSION', label: '资源讨论' },
]

function PostRow({
  post,
  likeCount,
  favorited,
}: {
  post: CommunityPost
  likeCount: number
  favorited: boolean
}) {
  const navigate = useNavigate()
  const href = ROUTES.POST.replace(':postId', post.postId)
  // 整块白框都是入口。原来只有标题那几个字能点，鼠标移到行上都变不成手型，
  // 用户会以为这一条坏了 —— 花蝉 2026-12-04 直接点出来的就是这个。
  return (
    <div
      role="link"
      tabIndex={0}
      data-post-id={post.postId}
      data-post-title={post.title}
      onClick={() => navigate(href)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          navigate(href)
        }
      }}
      className="post-card-paper flex items-start gap-3 rounded-lg p-3 bg-surface-elevated border border-rim hover:border-indigo hover:bg-surface-elevated/80 rim-light transition-[border-color,background-color] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 min-w-0">
          {post.pinned && (
            <span className="shrink-0 inline-flex items-center gap-1 text-[0.65rem] text-cinnabar border border-cinnabar/50 px-1.5 py-0.5">
              <Pin size={10} />
              置顶
            </span>
          )}
          {postTypeLabel(post.type) && (
            <span className="shrink-0 text-[0.65rem] text-indigo border border-indigo/40 px-1.5 py-0.5">
              {postTypeLabel(post.type)}
            </span>
          )}
          <span className="text-sm text-text-primary truncate">
            {post.title}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-1.5 text-xs text-text-muted">
          <span className="text-text-secondary">{post.authorName}</span>
          <span className="flex items-center gap-1">
            <MessageSquare size={12} />
            回复 {post.commentCount}
          </span>
          <span className="flex items-center gap-1">
            <ThumbsUp size={12} />
            {likeCount}
          </span>
          {favorited && (
            <span className="flex items-center gap-1 text-ochre">
              <Bookmark size={12} className="fill-current" />
              已收藏
            </span>
          )}
          <span className="flex items-center gap-1">
            <Eye size={12} />
            {post.viewCount}
          </span>
          <span className="flex items-center gap-1">
            最后回复
            {post.lastCommentAt ? <TimeDisplay iso={post.lastCommentAt} /> : <span>暂无</span>}
          </span>
        </div>
      </div>
    </div>
  )
}

function PostGroup({
  title,
  posts,
  likeCountOf,
  isFavorited,
}: {
  title?: string
  posts: CommunityPost[]
  likeCountOf: (post: CommunityPost) => number
  isFavorited: (post: CommunityPost) => boolean
}) {
  if (posts.length === 0) return null
  return (
    <section className="flex flex-col gap-3">
      {title && (
        <h2 className="font-display text-sm text-text-secondary tracking-wider">{title}</h2>
      )}
      {posts.map((post, i) => (
        <RevealOnScroll key={post.postId} delay={(i % 6) * 60}>
        <PostRow
          post={post}
          likeCount={likeCountOf(post)}
          favorited={isFavorited(post)}
        />
        </RevealOnScroll>
      ))}
    </section>
  )
}

export function PostListPage() {
  const { boardId } = useParams<{ boardId: string }>()
  const { page, pageSize, goTo } = usePagination()
  const { data, loading, error, run } = useRequest<PageResult<unknown>>()
  const [board, setBoard] = useState<CommunityBoardDetail | null>(null)
  const [sort, setSort] = useState<SortMode>('latest')
  const navigate = useNavigate()
  const [actionNotice, setActionNotice] = useState('')
  // 筛选状态写进 URL：别人分享的链接、刷新、从帖子详情点标签跳过来都能落地。
  // 三个条件（tag / type / keyword）互相独立，切换任何一个都要把页码归 1。
  const [searchParams, setSearchParams] = useSearchParams()
  const tag = searchParams.get('tag') ?? ''
  const type = searchParams.get('type') ?? ''
  const keyword = searchParams.get('q') ?? ''
  // 输入框是受控的本地态：每敲一个字就发请求会把后端打穿，也把 URL 写成一堆历史记录
  const [keywordDraft, setKeywordDraft] = useState(keyword)
  useEffect(() => {
    setKeywordDraft(keyword)
  }, [keyword])
  const patchParams = (patch: Record<string, string>) => {
    const params = new URLSearchParams(searchParams)
    for (const [key, value] of Object.entries(patch)) {
      if (value) params.set(key, value)
      else params.delete(key)
    }
    setSearchParams(params, { replace: true })
  }
  const setTag = (next: string) => patchParams({ tag: next })
  const location = useLocation()

  const notice = (location.state as { notice?: string } | null)?.notice

  useEffect(() => {
    if (!boardId) return
    let alive = true
    getBoard(boardId)
      .then((value) => {
        if (alive) setBoard(toBoardDetail(value))
      })
      .catch(() => {
        // 板块详情失败只影响标题与标签筛选，帖子列表仍可正常展示。
        if (alive) setBoard(null)
      })
    return () => {
      alive = false
    }
  }, [boardId])

  const apiSort = API_SORT[sort]

  useEffect(() => {
    if (!boardId) return
    run(() =>
      getPosts({
        boardId,
        page,
        pageSize,
        sort: apiSort,
        tag: tag || undefined,
        type: type || undefined,
        keyword: keyword || undefined,
      }),
    )
  }, [run, boardId, page, pageSize, apiSort, tag, type, keyword])

  const posts = useMemo(
    () =>
      (data?.items ?? [])
        .map(toPost)
        .filter((post): post is CommunityPost => post !== null),
    [data],
  )

  const availableTags = useMemo(() => {
    const tags = new Set<string>(board?.tags ?? [])
    posts.forEach((post) => post.tags.forEach((item) => tags.add(item)))
    return Array.from(tags)
  }, [board, posts])

  const pinnedPosts = posts.filter((post) => post.pinned)
  const normalPosts = posts.filter((post) => !post.pinned)
  const total = data?.total ?? 0

  const changeSort = (next: SortMode) => {
    if (next === sort) return
    setSort(next)
    goTo(1)
  }

  const changeTag = (next: string) => {
    setTag(next === tag ? '' : next)
    goTo(1)
  }

  /** 类型筛选：点已选中的那个等于取消，回到「全部」。 */
  const changeType = (next: string) => {
    patchParams({ type: next === type ? '' : next })
    goTo(1)
  }

  const submitKeyword = () => {
    patchParams({ q: keywordDraft.trim() })
    goTo(1)
  }

  const clearFilters = () => {
    patchParams({ tag: '', type: '', q: '' })
    setKeywordDraft('')
    goTo(1)
  }

  const hasFilter = Boolean(tag || type || keyword)

  // 右键动作统一交给 hook：帖子列表和话题页共用一份实现
  const { likeCountOf, isFavorited } = usePostContextActions({
    posts,
    navigate,
    onNotice: setActionNotice,
  })

  return (
    <PageLayout variant="public">
      <BackNav to={ROUTES.BOARDS} label="社区" />

      <Link
        to={ROUTES.BOARDS}
        className="inline-flex items-center gap-1 text-xs text-ochre hover:text-indigo mb-3"
      >
        <ChevronLeft size={14} />
        社区
      </Link>

      <InkBanner
        title={board?.name ?? '帖子'}
        seal="帖"
        subtitle={board?.description}
        action={
          <Link
            to={ROUTES.NEW_POST}
            className="btn-ink text-xs inline-flex items-center gap-2 self-start"
          >
            <Edit3 size={14} />
            发帖
          </Link>
        }
      />

      {notice && (
        // 2026-12-09：跟待审核条同一套「系统提示」语言 —— 浅赭色底 + 赭色左竖线。
        // 纸面上真正会"贴白纸"的是内容卡（帖子卡），系统消息不该跟内容卡抢同一个白。
        // 用色相（赭）而不是亮度（白）来标记「这是系统说的话」，两层就不会混。
        <div
          className="mb-4 rounded-lg border border-ochre/25 border-l-2 border-l-ochre bg-ochre/[0.09] px-4 py-2 text-sm text-text-secondary"
          style={{ boxShadow: 'var(--shadow-paper)' }}
        >
          {notice}
        </div>
      )}

      {actionNotice && (
        <div className="mb-4 flex items-center justify-between border border-ochre/40 bg-ochre/10 px-4 py-2 text-sm text-text-secondary">
          {actionNotice}
          <button
            type="button"
            onClick={() => setActionNotice('')}
            className="text-xs text-text-muted transition-colors hover:text-text-primary"
          >
            关闭
          </button>
        </div>
      )}

      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex items-center gap-1" role="group" aria-label="帖子排序">
          {(Object.keys(SORT_LABELS) as SortMode[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => changeSort(mode)}
              aria-pressed={sort === mode}
              className={`text-xs px-3 py-1 border transition-colors ${
                sort === mode
                  ? 'border-indigo text-indigo bg-indigo/15'
                  : 'border-rim text-text-muted hover:text-text-secondary'
              }`}
            >
              {SORT_LABELS[mode]}
            </button>
          ))}
        </div>

        {/* 搜索推到最右，和排序组之间留出呼吸；窄屏放不下时整块换行 */}
        <form
          className="ml-auto flex items-center gap-1"
          onSubmit={(event) => {
            event.preventDefault()
            submitKeyword()
          }}
        >
          <label htmlFor="post-keyword" className="sr-only">
            搜索帖子
          </label>
          <input
            id="post-keyword"
            type="search"
            value={keywordDraft}
            onChange={(event) => setKeywordDraft(event.target.value)}
            placeholder="搜索标题或正文"
            maxLength={80}
            className="h-7 w-44 rounded-sm border border-rim bg-transparent px-2 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus-visible:border-indigo"
          />
          <button
            type="submit"
            aria-label="搜索"
            className="inline-flex h-7 w-7 items-center justify-center rounded-sm border border-rim text-text-muted transition-colors hover:border-indigo hover:text-indigo"
          >
            <Search size={13} />
          </button>
        </form>

        {hasFilter && (
          <button
            type="button"
            onClick={clearFilters}
            className="inline-flex items-center gap-1 text-xs text-text-muted transition-colors hover:text-ochre"
          >
            <X size={12} />
            清除筛选
          </button>
        )}
      </div>

      {/* 帖子类型：与后端 POST_TYPES 七种一一对应。放在排序下面单独一行，
          窄屏也不会和排序按钮挤成一坨。 */}
      <div className="flex flex-wrap items-center gap-2 mb-4" role="group" aria-label="帖子类型">
        <span className="text-xs text-text-muted">类型</span>
        <button
          type="button"
          onClick={() => changeType('')}
          aria-pressed={type === ''}
          className={`text-xs px-3 py-1 border transition-colors ${
            type === ''
              ? 'border-ochre text-ochre bg-ochre/10'
              : 'border-rim text-text-muted hover:text-text-secondary'
          }`}
        >
          全部
        </button>
        {TYPE_FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => changeType(item.key)}
            aria-pressed={type === item.key}
            className={`text-xs px-3 py-1 border transition-colors ${
              type === item.key
                ? 'border-ochre text-ochre bg-ochre/10'
                : 'border-rim text-text-muted hover:text-text-secondary'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {availableTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 mb-4">
          <span className="text-xs text-text-muted">标签</span>
          {availableTags.map((item) => (
            <TagChip
              key={item}
              label={item}
              active={tag === item}
              onClick={() => changeTag(item)}
            />
          ))}
        </div>
      )}

      <PendingReviewStrip />

      {loading && <LoadingState text="正在加载帖子" />}

      {!loading && error && (
        <ErrorState
          message="帖子加载失败，请稍后重试。"
          onRetry={() => {
            if (!boardId) return
            run(() =>
              getPosts({
                boardId,
                page,
                pageSize,
                sort: apiSort,
                tag: tag || undefined,
                type: type || undefined,
                keyword: keyword || undefined,
              }),
            )
          }}
        />
      )}

      {!loading && !error && posts.length === 0 && (
        <EmptyState
          icon={<MessageSquare size={32} />}
          title={hasFilter ? '没有匹配的帖子' : '这个版块还没有帖子'}
          text={
            hasFilter
              ? '当前筛选条件没有匹配的帖子，可以清除筛选查看全部。'
              : '版块内还没有公开的讨论。'
          }
          action={
            hasFilter ? (
              <button
                type="button"
                onClick={clearFilters}
                className="btn-ink-ghost text-xs mt-2"
              >
                清除筛选
              </button>
            ) : (
              <Link
                to={ROUTES.NEW_POST}
                className="btn-ink text-xs inline-flex items-center gap-2 mt-2"
              >
                <Edit3 size={14} />
                去发第一帖
              </Link>
            )
          }
        />
      )}

      {!loading && !error && posts.length > 0 && (
        <div className="flex flex-col gap-6">
          <PostGroup
            title="置顶"
            posts={pinnedPosts}
            likeCountOf={likeCountOf}
            isFavorited={isFavorited}
          />
          <PostGroup
            title={pinnedPosts.length ? '全部帖子' : ''}
            posts={normalPosts}
            likeCountOf={likeCountOf}
            isFavorited={isFavorited}
          />
        </div>
      )}

      {!loading && !error && total > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={total} onChange={goTo} />
      )}
    </PageLayout>
  )
}
