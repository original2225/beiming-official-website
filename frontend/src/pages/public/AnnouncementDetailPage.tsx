/** 公告详情页 */
import { useEffect } from 'react'
import { useParams, useLocation, Link } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getContentDetail } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import type { ContentDetailView } from '../../types/view-models'

export function AnnouncementDetailPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  /** 从列表点进来时标题随 state 带过来，新页面一挂载就有 —— 共享元素过渡靠它匹配。 */
  const initialTitle = (location.state as { title?: string } | null)?.title
  const { data, loading, error, run } = useRequest<ContentDetailView>()

  useEffect(() => { if (id) run(() => getContentDetail(id)) }, [run, id])

  return (
    <PageLayout variant="public">
      <Link to={ROUTES.ANNOUNCEMENTS} className="text-xs text-ochre hover:text-indigo mb-4 inline-block">← 返回公告</Link>
      {loading && <LoadingState />}
      {error && <ErrorState message="公告加载失败" />}
      {(initialTitle || data?.title) && (
        <h1
          style={{ viewTransitionName: `ann-title-${id ?? 'unknown'}` }}
          className="font-display text-2xl text-indigo mb-2 flex items-center gap-2"
        >
          <Seal text="文" />
          {initialTitle ?? data?.title}
        </h1>
      )}
      {data && (
        <article>
          <InkStroke className="mb-4" />
          {data.publishedAt && <p className="text-xs text-text-muted mb-4"><TimeDisplay iso={data.publishedAt} /></p>}
          <div className="text-text-secondary text-sm leading-relaxed">{data.body ?? data.content ?? '暂无内容'}</div>
        </article>
      )}
    </PageLayout>
  )
}
