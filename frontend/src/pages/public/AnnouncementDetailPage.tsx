/** 公告详情页 —— 面包屑 + 正文排版 + 相邻公告 */
import { useEffect, useState } from 'react'
import { useParams, useLocation } from 'react-router-dom'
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

/** 详情接口比前端 ContentDetailView 多返回分类、标签和作者，按实际形状读 */
interface AnnouncementDetail {
  title: string
  summary?: string
  body?: string
  content?: string
  publishedAt?: string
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

  const body = data?.body ?? data?.content ?? ''
  const category = textOf(data?.category)
  const tags = tagsOf(data?.tags)

  return (
    <PageLayout variant="public">
      <article className="mx-auto max-w-3xl">
        <ContentBreadcrumb section="公告" to={ROUTES.ANNOUNCEMENTS} current={data?.title ?? initialTitle} />

        {loading && <LoadingState text="正在加载公告" />}
        {!loading && error && (
          <ErrorState message="公告加载失败" onRetry={() => setReloadKey((key) => key + 1)} />
        )}

        {(initialTitle || data?.title) && (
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
