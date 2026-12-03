/** 指南中心 */
import { useEffect, useMemo } from 'react'
import { TransitionLink } from '../../components/common/TransitionLink'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getGuides } from '../../api/modules/public'
import type { GuideSummary } from '../../types/domain'
import type { PageResult } from '../../types/api'

/** 指南总量在一屏之内，一次取完才能按分类成组；分页会把同一章拆到两页上。 */
const PAGE_SIZE = 100

/**
 * 顺序口径跟着文档站的文件夹走：分类按名称里的数字前缀（1-基本信息、2-原版群组服…），
 * 组内按 slug 里的文件编号（1.1、1.2、2.411…）。后端默认按更新时间排，
 * 一次批量导入后所有文章时间相同，靠它排出来的顺序是乱的。
 */
function categoryRank(name: string): number[] {
  const m = /^(\d+(?:\.\d+)*)/.exec(name.trim())
  return m ? m[1].split('.').map(Number) : [999]
}

function articleRank(slug: string): number[] {
  // slug 形如 guide-vanilla-2-411-coding-allitems，取其中最长的一段数字串
  const m = /-(\d+-\d+(?:-\d+)?)(?:-|$)/.exec(slug)
  return m ? m[1].split('-').map(Number) : [999]
}

function compareRank(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? -1
    const y = b[i] ?? -1
    if (x !== y) return x - y
  }
  return 0
}

export function GuideListPage() {
  const { data, loading, run } = useRequest<PageResult<GuideSummary>>()

  useEffect(() => { run(() => getGuides({ page: 1, pageSize: PAGE_SIZE })) }, [run])

  /** 按分类归拢，分类之间按编号排，组内按文件编号排。 */
  const groups = useMemo(() => {
    const items = data?.items ?? []
    const map = new Map<string, GuideSummary[]>()
    for (const item of items) {
      const key = item.category || '未分类'
      const list = map.get(key)
      if (list) list.push(item)
      else map.set(key, [item])
    }
    return [...map.entries()]
      .sort((a, b) => compareRank(categoryRank(a[0]), categoryRank(b[0])))
      .map(([name, list]) => ({
        name,
        items: [...list].sort((a, b) => compareRank(articleRank(a.slug), articleRank(b.slug))),
      }))
  }, [data])

  return (
    <PageLayout variant="public">
      <h1 className="font-display text-2xl text-indigo mb-2 flex items-center gap-2">
        <Seal text="指" />
        指南中心
      </h1>
      <InkStroke className="mb-6" />
      {loading && <LoadingState />}
      {!loading && !groups.length && <EmptyState text="暂无指南" />}

      <div className="space-y-10">
        {groups.map((group) => (
          <section key={group.name}>
            <h2 className="font-display text-lg text-ochre mb-3 flex items-baseline gap-2">
              {group.name}
              <span className="text-xs text-text-muted font-body">{group.items.length} 篇</span>
            </h2>
            <div className="grid grid-cols-2 gap-3">
              {group.items.map((g) => (
                <TransitionLink
                  key={g.guideId}
                  to={`/guides/${g.guideId}`}
                  state={{ title: g.title }}
                  className="panel-ink p-3 hover:border-indigo"
                >
                  {/* 共享元素：这个标题会原地放大成详情页标题。名字带 guideId，一次只匹配被点的那条。 */}
                  <p style={{ viewTransitionName: `guide-title-${g.guideId}` }} className="text-sm text-text-primary">{g.title}</p>
                </TransitionLink>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageLayout>
  )
}
