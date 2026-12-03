/** 指南详情页 */
import { useEffect } from 'react'
import { useParams, useLocation, Link } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { useRequest } from '../../hooks/useRequest'
import { getGuideDetail } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import type { GuideDetailView } from '../../types/view-models'

export function GuideDetailPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  /**
   * 从列表点进来时，标题已经随 state 传过来了 —— 新页面一挂载就能拿到。
   * 共享元素过渡就是靠这个：如果等接口回来再渲染标题，
   * startViewTransition 拍新快照时标题还不存在，过渡会退化成整页淡入。
   */
  const initialTitle = (location.state as { title?: string } | null)?.title
  const { data, loading, error, run } = useRequest<GuideDetailView>()

  useEffect(() => { if (id) run(() => getGuideDetail(id)) }, [run, id])

  return (
    <PageLayout variant="public">
      <Link to={ROUTES.GUIDES} className="text-xs text-ochre hover:text-indigo mb-4 inline-block">← 返回指南</Link>
      {loading && <LoadingState />}
      {error && <ErrorState message="指南加载失败" />}
      {(initialTitle || data?.title) && (
        <h1
          style={{ viewTransitionName: `guide-title-${id ?? 'unknown'}` }}
          className="font-display text-2xl text-indigo mb-2 flex items-center gap-2"
        >
          <Seal text="详" />
          {initialTitle ?? data?.title}
        </h1>
      )}
      {data && (
        <article>
          <InkStroke className="mb-4" />
          <p className="text-xs text-text-muted mb-4">更新于 <TimeDisplay iso={data.updatedAt} /></p>
          <div className="text-text-secondary text-sm leading-relaxed">
            {data.body || data.content ? <Prose text={data.body || data.content} /> : '暂无内容'}
          </div>
        </article>
      )}
    </PageLayout>
  )
}
