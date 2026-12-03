/**
 * 单个话题下的帖子 — /community/topics/:tag
 *
 * 话题跨板块，所以这里不带 boardId，只按 tag 拉 `GET /community/posts?tag=`。
 * 后端按同一套归一化口径匹配（去 #、去空白、小写），`#公告` 与 `公告` 筛出来是一回事。
 */

import { useEffect, useMemo } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, Hash, MessageSquare, ThumbsUp } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { getPosts } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { toPost, type CommunityPost } from './communityAdapters'

export function TopicPostsPage() {
  const { tag = '' } = useParams<{ tag: string }>()
  const { data, loading, error, run } = useRequest<unknown>()

  useEffect(() => {
    if (!tag) return
    run(() => getPosts({ tag, page: 1, pageSize: 20 }))
  }, [run, tag])

  const posts = useMemo(() => {
    const raw = (data as { items?: unknown[] } | null)?.items ?? []
    return raw.map(toPost).filter((post): post is CommunityPost => post !== null)
  }, [data])

  return (
    <PageLayout variant="public">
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

      {loading && <LoadingState text="正在加载话题下的帖子" />}

      {!loading && error && (
        <ErrorState message="帖子暂时取不到，请稍后再试。" onRetry={() => run(() => getPosts({ tag, page: 1, pageSize: 20 }))} />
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
          {posts.map((post) => (
            <Link
              key={post.postId}
              to={ROUTES.POST.replace(':postId', post.postId)}
              className="panel-glass p-4 flex flex-col gap-2 hover:border-ochre transition-colors"
            >
              <span className="font-display text-base text-ink-100">{post.title}</span>
              {post.summary && <span className="text-sm text-text-muted line-clamp-2">{post.summary}</span>}
              <span className="flex flex-wrap items-center gap-3 text-xs text-text-muted">
                <span>{post.authorName}</span>
                {post.createdAt && <TimeDisplay iso={post.createdAt} />}
                <span className="inline-flex items-center gap-1">
                  <MessageSquare size={12} />
                  {post.commentCount}
                </span>
                <span className="inline-flex items-center gap-1">
                  <ThumbsUp size={12} />
                  {post.likeCount}
                </span>
                {post.tags.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-ochre">
                    <Hash size={12} />
                    {post.tags.join(' · ')}
                  </span>
                )}
              </span>
            </Link>
          ))}
        </div>
      )}
    </PageLayout>
  )
}
