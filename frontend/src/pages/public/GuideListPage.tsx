/**
 * 指南中心 — 按分类成组，支持关键字检索
 *
 * 数据来自 `GET /guides/articles`（只返回当前用户可见的已发布条目）。
 * 一次取 100 条按分类成组：分页会把同一章拆到两页上，读者反而找不到顺序。
 * 搜索走接口的 `keyword`，不在本地过滤 —— 本地过滤只能命中已加载的这一页。
 */
import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { TransitionLink } from '../../components/common/TransitionLink'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getGuides } from '../../api/modules/public'
import { describeApiError } from '../../api/errorMessages'
import { ROUTES } from '../../constants/routes'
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
  const [draft, setDraft] = useState('')
  const [keyword, setKeyword] = useState('')
  const { data, loading, error, run } = useRequest<PageResult<GuideSummary>>()

  useEffect(() => {
    run(() => getGuides({ page: 1, pageSize: PAGE_SIZE, keyword: keyword || undefined }))
  }, [run, keyword])

  /** 按分类归拢，分类之间按编号排，组内按文件编号排；置顶条目浮到组首。 */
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
        items: [...list].sort((a, b) => {
          if (Boolean(a.pinned) !== Boolean(b.pinned)) return a.pinned ? -1 : 1
          return compareRank(articleRank(a.slug), articleRank(b.slug))
        }),
      }))
  }, [data])

  const total = data?.total ?? 0

  return (
    <PageLayout variant="public">
      <div className="flex items-start justify-between gap-4 flex-wrap mb-2">
        <h1 className="font-display text-2xl text-indigo flex items-center gap-2">
          <Seal text="指" />
          指南中心
        </h1>
        {!loading && !error && <span className="text-xs text-text-muted mt-2">共 {total} 篇</span>}
      </div>
      <InkStroke className="mb-4" />

      <form
        role="search"
        className="flex gap-2 mb-6"
        onSubmit={(event) => {
          event.preventDefault()
          setKeyword(draft.trim())
        }}
      >
        <input
          type="search"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="搜索标题、正文或标签"
          aria-label="搜索指南"
          className="w-64 border border-rim bg-transparent px-3 py-1.5 text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-indigo"
        />
        <button type="submit" className="btn-ink text-xs px-3 py-1.5 flex items-center gap-1">
          <Search size={13} />
          搜索
        </button>
        {keyword && (
          <button
            type="button"
            onClick={() => {
              setDraft('')
              setKeyword('')
            }}
            className="text-xs text-ochre hover:text-indigo"
          >
            清除
          </button>
        )}
      </form>

      {loading && <LoadingState />}

      {!loading && error && (
        <ErrorState
          message={
            error.code < 0
              ? '网络异常，请检查连接后重试'
              : describeApiError(error.code, error.message)
          }
          onRetry={() =>
            run(() => getGuides({ page: 1, pageSize: PAGE_SIZE, keyword: keyword || undefined }))
          }
        />
      )}

      {!loading && !error && groups.length === 0 && (
        <EmptyState
          title={keyword ? '没有匹配的指南' : '还没有公开指南'}
          text={
            keyword
              ? `没有找到和「${keyword}」相关的条目，换个词试试，或者清除搜索查看全部。`
              : '安装、开服、指令与规则文档发布后会出现在这里。'
          }
          action={
            keyword ? (
              <button
                onClick={() => {
                  setDraft('')
                  setKeyword('')
                }}
                className="btn-ink-ghost text-xs px-3 py-1"
              >
                清除搜索
              </button>
            ) : null
          }
        />
      )}

      <div className="space-y-10">
        {groups.map((group) => (
          <section key={group.name} id={`category-${group.name}`}>
            <h2 className="font-display text-lg text-ochre mb-3 flex items-baseline gap-2">
              {group.name}
              <span className="text-xs text-text-muted font-body">{group.items.length} 篇</span>
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {group.items.map((g) => (
                <TransitionLink
                  key={g.guideId}
                  to={ROUTES.GUIDE_DETAIL.replace(':id', g.guideId)}
                  state={{ title: g.title }}
                  className="panel-ink p-3 hover:border-indigo"
                >
                  <div className="flex items-start justify-between gap-2">
                    {/* 共享元素：这个标题会原地放大成详情页标题。名字带 guideId，一次只匹配被点的那条。 */}
                    <p
                      style={{ viewTransitionName: `guide-title-${g.guideId}` }}
                      className="text-sm text-text-primary"
                    >
                      {g.title}
                    </p>
                    {g.pinned && (
                      <span className="shrink-0 text-[10px] px-1.5 py-0.5 border border-ochre/50 text-ochre">
                        置顶
                      </span>
                    )}
                  </div>
                  {g.summary && (
                    <p className="mt-1 text-xs text-text-muted line-clamp-2">{g.summary}</p>
                  )}
                  <div className="mt-2 flex items-center gap-2 flex-wrap text-[10px] text-text-muted">
                    <TimeDisplay iso={g.updatedAt} />
                    {g.tags?.slice(0, 3).map((tag) => (
                      <span key={tag} className="px-1.5 py-0.5 border border-rim">
                        {tag}
                      </span>
                    ))}
                    {g.degraded && <span className="text-ochre">内容可能已过时</span>}
                  </div>
                </TransitionLink>
              ))}
            </div>
          </section>
        ))}
      </div>
    </PageLayout>
  )
}
