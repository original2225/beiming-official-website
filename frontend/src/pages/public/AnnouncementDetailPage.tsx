/** 公告详情页 —— 面包屑 + 正文排版 + 相邻公告 */
import { useEffect, useState } from 'react'
import { Link, useParams, useLocation } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { AdjacentNav, ContentBreadcrumb } from '../../components/content/navigation'
import { useRequest } from '../../hooks/useRequest'
import { getContentDetail, getContentItems } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import { tagsOf, textOf } from '../../components/content/format'
import type { PageResult } from '../../types/api'

/**
 * 详情接口比前端 ContentDetailView 多返回分类、标签和作者，按实际形状读。
 *
 * 字段取自 ContentModule.detailMap()：contentId / type / slug / title / summary /
 * coverUrl / category{...}|null / tags[{...}] / visibility / authorDisplayName /
 * memberSnapshot / publishedAt / updatedAt / createdAt / visibleFrom / visibleUntil /
 * body / seo —— **没有 `content` 字段**，旧实现回退读它，那个分支永远拿不到值。
 */
interface AnnouncementDetail {
  title: string
  summary?: string
  body?: string
  publishedAt?: string
  updatedAt?: string
  category?: unknown
  tags?: unknown
  authorDisplayName?: string
}

interface AnnouncementBrief {
  contentId: string
  title: string
}

export function AnnouncementDetailPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  /** 从列表点进来时标题随 state 带过来，新页面一挂载就有 —— 共享元素过渡靠它匹配。 */
  const initialTitle = (location.state as { title?: string } | null)?.title
  const [reloadKey, setReloadKey] = useState(0)
  const { data, loading, error, run } = useRequest<AnnouncementDetail>()
  const { data: list, run: runList } = useRequest<PageResult<AnnouncementBrief>>()

  useEffect(() => { if (id) run(() => getContentDetail(id) as unknown as Promise<AnnouncementDetail>) }, [run, id, reloadKey])

  // 相邻条目没有独立接口，只能取同序列表（发布时间倒序）再定位当前条
  useEffect(() => {
    runList(() => getContentItems({ page: 1, pageSize: 100 }) as unknown as Promise<PageResult<AnnouncementBrief>>)
  }, [runList])

  const index = list?.items.findIndex((item) => item.contentId === id) ?? -1
  const previous = index > 0 ? list?.items[index - 1] : undefined
  const next = index >= 0 && list ? list.items[index + 1] : undefined

  const body = data?.body ?? ''
  const category = textOf(data?.category)
  const tags = tagsOf(data?.tags)

  return (
    <PageLayout variant="public">
      <article className="mx-auto max-w-3xl">
        <ContentBreadcrumb section="公告" to={ROUTES.ANNOUNCEMENTS} current={data?.title ?? initialTitle} />

        {loading && <LoadingState text="正在加载公告" />}
        {!loading && error && (
          <div>
            {/* 后端把「不存在」和「不再公开」分成两个码，界面不能都盖成一句「加载失败」 */}
            <ErrorState
              message={
                error.code === 43400
                  ? '找不到这条公告，链接可能已经失效。'
                  : error.code === 43412
                    ? '这条公告已经下线，或者还没到公开时间。'
                    : error.code < 0
                      ? '网络异常，没能加载公告，请检查连接后重试。'
                      : `公告加载失败（错误码 ${error.code}）`
              }
              onRetry={() => setReloadKey((key) => key + 1)}
            />
            <p className="mt-2 text-center text-xs text-text-muted">
              <Link to={ROUTES.ANNOUNCEMENTS} className="text-ochre transition-colors hover:text-indigo">
                先看看其他公告
              </Link>
            </p>
          </div>
        )}

        {/* 标题占位只在加载中出现；请求失败时不能把标题留着，否则看起来像加载成功了 */}
        {(data?.title || (loading && initialTitle)) && (
          <header>
            <h1
              style={{ viewTransitionName: `ann-title-${id ?? 'unknown'}` }}
              className="flex items-center gap-2 font-display text-2xl leading-snug text-indigo"
            >
              <Seal text="文" />
              {data?.title ?? initialTitle}
            </h1>
            <InkStroke className="my-5" />
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-muted">
              {category && <span className="text-ochre">{category}</span>}
              {data?.publishedAt && (
                <span>
                  发布于 <TimeDisplay iso={data.publishedAt} />
                </span>
              )}
              {data?.authorDisplayName && <span>{data.authorDisplayName}</span>}
            </div>
            {!!tags.length && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {tags.map((tag) => <span key={tag} className="chip-ink">{tag}</span>)}
              </div>
            )}
          </header>
        )}

        {data && (
          <div className="mt-8">
            {data.summary && <p className="mb-6 border-l-2 border-indigo pl-4 text-sm leading-relaxed text-text-secondary">{data.summary}</p>}
            {body ? (
              <Prose text={body} />
            ) : (
              <EmptyState title="暂无正文" text="这条公告还没有填写正文内容。" />
            )}
          </div>
        )}

        <AdjacentNav
          previous={previous && { to: `${ROUTES.ANNOUNCEMENTS}/${previous.contentId}`, title: previous.title }}
          next={next && { to: `${ROUTES.ANNOUNCEMENTS}/${next.contentId}`, title: next.title }}
        />
      </article>
    </PageLayout>
  )
}
