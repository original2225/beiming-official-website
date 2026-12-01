/** 指南中心 */
import { useEffect } from 'react'
import { TransitionLink } from '../../components/common/TransitionLink'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { getGuides } from '../../api/modules/public'
import type { GuideSummary } from '../../types/domain'
import type { PageResult } from '../../types/api'

export function GuideListPage() {
  const { page, pageSize, goTo } = usePagination()
  const { data, loading, run } = useRequest<PageResult<GuideSummary>>()

  useEffect(() => { run(() => getGuides({ page, pageSize })) }, [run, page, pageSize])

  return (
    <PageLayout variant="public">
      <h1 className="font-display text-2xl text-indigo mb-2 flex items-center gap-2">
        <Seal text="指" />
        指南中心
      </h1>
      <InkStroke className="mb-6" />
      {loading && <LoadingState />}
      {!loading && !data?.items.length && <EmptyState text="暂无指南" />}
      <div className="grid grid-cols-2 gap-3">
        {data?.items.map((g) => (
          <TransitionLink
            key={g.guideId}
            to={`/guides/${g.guideId}`}
            state={{ title: g.title }}
            className="panel-ink p-3 hover:border-indigo"
          >
            {/* 共享元素：这个标题会原地放大成详情页标题。名字带 guideId，一次只匹配被点的那条。 */}
            <p style={{ viewTransitionName: `guide-title-${g.guideId}` }} className="text-sm text-text-primary">{g.title}</p>
            <p className="text-xs text-text-muted mt-1">{g.category}</p>
          </TransitionLink>
        ))}
      </div>
      {data && data.total > pageSize && <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />}
    </PageLayout>
  )
}
