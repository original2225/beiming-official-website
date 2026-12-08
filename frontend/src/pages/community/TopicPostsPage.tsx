/**
 * 单个话题下的帖子 — /community/topics/:tag
 *
 * 话题跨板块，所以这里不带 boardId，只按 tag 拉 `GET /community/posts?tag=`。
 * 后端按同一套归一化口径匹配（去 #、去空白、小写），`#公告` 与 `公告` 筛出来是一回事。
 */

import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Hash, MessageSquare, ThumbsUp } from 'lucide-react'
import { BackNav } from '../../components/content/BackNav'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { usePostContextActions } from '../../hooks/usePostContextActions'
import { getPosts } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { toPost, type CommunityPost } from './communityAdapters'
import { leadSentence } from '../../lib/leadText'
import { RevealOnScroll } from '../../lib/scrollMotion'

const PAGE_SIZE = 20

export function TopicPostsPage() {
  const { tag = '' } = useParams<{ tag: string }>()
  const [page, setPage] = useState(1)
  const { data, loading, error, run } = useRequest<unknown>()
  const navigate = useNavigate()
  const [actionNotice, setActionNotice] = useState('')

  useEffect(() => {
    if (!tag) return
    run(() => getPosts({ tag, page, pageSize: PAGE_SIZE }))
  }, [run, tag, page])

  const posts = useMemo(() => {
    const raw = (data as { items?: unknown[] } | null)?.items ?? []
    return raw.map(toPost).filter((post): post is CommunityPost => post !== null)
  }, [data])

  const total = (data as { total?: number } | null)?.total ?? 0

  // 右键点赞 / 收藏 / 举报，与板块帖子列表共用同一份实现
  const { likeCountOf, isFavorited } = usePostContextActions({
    posts,
    navigate,
    onNotice: setActionNotice,
  })
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <PageLayout variant="public">
      <BackNav to={ROUTES.BOARDS} label="社区" />

      <InkBanner
        title={`#${tag}`}
        seal="题"
        subtitle="这个话题下已公开的帖子。"
        action={
          <Link
            to={ROUTES.TOPICS}
            className="btn-ink-ghost text-xs inline-flex items-center gap-2 self-start"
          >
            <ArrowLeft size={14} />
            全部话题
          </Link>
        }
      />

      {actionNotice && (
        <div className="mb-3 flex items-center justify-between border border-ochre/40 bg-ochre/10 px-4 py-2 text-sm text-text-secondary">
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

      {!loading && !error && total > 0 && (
        <p className="mb-3 text-xs text-text-muted">
          共 {total} 篇公开帖子
        </p>
      )}

      {loading && <LoadingState text="正在加载话题下的帖子" />}

      {!loading && error && (
        <ErrorState message="帖子暂时取不到，请稍后再试。" onRetry={() => run(() => getPosts({ tag, page, pageSize: PAGE_SIZE }))} />
      )}

      {!loading && !error && posts.length === 0 && (
        <EmptyState
          title="这个话题下还没有公开的帖子"
          text="帖子发出后需要审核通过才会出现在这里。"
          action={
            <Link to={ROUTES.NEW_POST} className="btn-ink text-xs">
              去发帖
            </Link>
          }
        />
      )}

      {!loading && !error && posts.length > 0 && (
        <div className="flex flex-col gap-3">
          {posts.map((post, i) => (
            <RevealOnScroll key={post.postId} delay={(i % 6) * 60}>
            <Link
              to={ROUTES.POST.replace(':postId', post.postId)}
              data-post-id={post.postId}
              className="panel-glass p-4 flex flex-col gap-2 hover:border-ochre transition-colors"
            >
              <span className="font-display text-base text-ink-100">{post.title}</span>
              {post.summary && <span className="text-sm text-text-muted">{leadSentence(post.summary)}</span>}
              <span className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
                <span>{post.authorName}</span>
                {post.createdAt && <TimeDisplay iso={post.createdAt} />}
                <span className="inline-flex items-center gap-1">
                  <MessageSquare size={12} />
                  {post.commentCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <ThumbsUp size={12} />
                  {likeCountOf(post)}
                </span>
                {isFavorited(post) && <span className="text-ochre">已收藏</span>}
                {post.tags.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-ochre">
                    <Hash size={12} />
                    {post.tags.join(' · ')}
                  </span>
                )}
              </span>
            </Link>
            </RevealOnScroll>
          ))}
        </div>
      )}

      {!loading && !error && totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            className="border border-rim px-3 py-1 text-xs text-text-secondary disabled:opacity-40"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            上一页
          </button>
          <span className="text-xs text-text-muted">
            {page} / {totalPages}
          </span>
          <button
            className="border border-rim px-3 py-1 text-xs text-text-secondary disabled:opacity-40"
            disabled={page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </PageLayout>
  )
}
