/** 更新日志页 */
import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { getChangelogReleases } from '../../api/modules/public'
import type { ChangelogSummary } from '../../types/domain'
import type { PageResult } from '../../types/api'

export function ChangelogPage() {
  const { page, pageSize, goTo } = usePagination()
  const { data, loading, run } = useRequest<PageResult<ChangelogSummary>>()

  useEffect(() => { run(() => getChangelogReleases({ page, pageSize })) }, [run, page, pageSize])

  return (
    <PageLayout variant="public">
      <h1 className="font-display text-2xl text-indigo mb-2 flex items-center gap-2">
        <Seal text="历" />
        更新日志
      </h1>
      <InkStroke className="mb-6" />
      {loading && <LoadingState />}
      {!loading && !data?.items?.length && <EmptyState text="暂无更新" />}
      {/* ⚠ 一律写 `?.items?.` 两级：`data?.items.length` 只保护了 data，
          后端一旦少给 items 就在 undefined 上取 length 抛错，整页白屏。
          `c.groups?.length` 同理 —— 列表只用来判断「这条有没有分组」，不当标签渲染。 */}
      {data?.items?.map((c) => (
        <Link key={c.releaseId} to={`/changelog/${c.releaseId}`} className="block panel-ink p-3 mb-2 hover:border-indigo">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm text-ochre">{c.versionName}</span>
            <span className="text-sm text-text-primary">{c.title}</span>
            <span className="text-xs text-text-muted ml-auto"><TimeDisplay iso={c.releasedAt ?? c.publishedAt ?? ''} /></span>
          </div>
          {!!c.groups?.length && (
            <div className="mt-1 flex gap-1">
              {c.groups.map((g, i) => (
                <span key={g.groupId ?? g.title ?? i} className="chip-ink">{g.title ?? g.type}</span>
              ))}
            </div>
          )}
        </Link>
      ))}
      {!!data && data.total > pageSize && <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />}
    </PageLayout>
  )
}
