/** 公告列表页 —— 分类筛选 + 分页 */
import { useEffect, useState } from 'react'
import { TransitionLink } from '../../components/common/TransitionLink'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { getCategories, getContentItems } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import { NOTICE_CATEGORY_PREFIX, categoriesOf, textOf } from '../../components/content/format'
import { cn } from '../../utils/cn'
import type { PageResult } from '../../types/api'
import { leadSentence } from '../../lib/leadText'
import { RevealOnScroll } from '../../lib/scrollMotion'

/** 按后端实际返回的形状读：分类是对象，摘要字段前端类型里还没有 */
interface AnnouncementItem {
  contentId: string
  title: string
  summary?: string
  category?: unknown
  publishedAt?: string
}

const PAGE_SIZE = 12

export function AnnouncementListPage() {
  const { page, pageSize, goTo, reset } = usePagination({ defaultPageSize: PAGE_SIZE })
  const [categoryId, setCategoryId] = useState('')
  // 失败后靠这个计数重跑同一个 effect，比把 run 放进按钮回调更不容易漏依赖
  const [reloadKey, setReloadKey] = useState(0)
  const { data, loading, error, run } = useRequest<PageResult<AnnouncementItem>>()
  const { data: categoryData, run: runCategories } = useRequest<unknown>()

  useEffect(() => { runCategories(() => getCategories()) }, [runCategories])

  useEffect(() => {
    run(() => getContentItems({
      page,
      pageSize,
      categoryId: categoryId || undefined,
    }) as unknown as Promise<PageResult<AnnouncementItem>>)
  }, [run, page, pageSize, categoryId, reloadKey])

  // 共表里既有 guide-* 又有 notice-*，公告只显示自己那套（全服通告 / 各服务器）
  const categories = categoriesOf(categoryData).filter((item) =>
    item.slug.startsWith(NOTICE_CATEGORY_PREFIX),
  )

  const chooseCategory = (next: string) => {
    if (next === categoryId) return
    setCategoryId(next)
    // 换分类必须回到第一页：停在第 3 页会看到空列表，用户会以为这个分类没有内容
    reset()
  }

  return (
    <PageLayout variant="public">
      <div className="mx-auto max-w-3xl">
        <header className="mb-8">
          <p className="font-display text-[11px] tracking-[0.4em] text-text-muted">ANNOUNCEMENTS</p>
          <h1 className="mt-2 flex items-center gap-2 font-display text-2xl text-indigo">
            <Seal text="公" />
            公告
          </h1>
          <p className="mt-3 max-w-2xl text-sm leading-relaxed text-text-secondary">
            站点公告、维护安排与规则修订的正式发布栏。
          </p>
          <InkStroke className="mt-5" />
        </header>

        {!!categories.length && (
          <div role="group" aria-label="按分类筛选" className="mb-6 flex flex-wrap gap-2">
            {[{ categoryId: '', name: '全部' }, ...categories].map((category) => {
              const active = category.categoryId === categoryId
              return (
                <button
                  key={category.categoryId || 'all'}
                  type="button"
                  aria-pressed={active}
                  onClick={() => chooseCategory(category.categoryId)}
                  className={cn('chip-ink', active && 'chip-ink-active')}
                >
                  {category.name}
                </button>
              )
            })}
          </div>
        )}

        {loading && <LoadingState text="正在加载公告" />}
        {!loading && error && (
          <ErrorState message="公告加载失败" onRetry={() => setReloadKey((key) => key + 1)} />
        )}
        {!loading && !error && data && data.items.length === 0 && (
          <EmptyState
            title={categoryId ? '该分类暂无公告' : '暂无公告'}
            text={categoryId ? '这个分类下还没有发布内容，可以切换到其他分类或查看全部。' : '站点还没有发布公告，新的通知会出现在这里。'}
            action={categoryId ? (
              <button type="button" onClick={() => chooseCategory('')} className="btn-ink-ghost px-4 py-1.5 text-xs">
                查看全部公告
              </button>
            ) : undefined}
          />
        )}
        {!loading && !error && !!data?.items.length && (
          <ol className="space-y-3">
            {data.items.map((item, i) => {
              const category = textOf(item.category)
              return (
                <RevealOnScroll as="li" key={item.contentId} delay={(i % 6) * 60}>
                  <TransitionLink
                    to={`${ROUTES.ANNOUNCEMENTS}/${item.contentId}`}
                    state={{ title: item.title }}
                    className="group block panel-ink p-5 transition-colors hover:border-indigo"
                  >
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                      {category && <span className="text-xs text-ochre">{category}</span>}
                      {/* 共享元素：点进去时这个标题会原地放大成详情页标题 */}
                      <h2
                        style={{ viewTransitionName: `ann-title-${item.contentId}` }}
                        className="font-display text-lg text-text-primary transition-colors group-hover:text-indigo"
                      >
                        {item.title}
                      </h2>
                    </div>
                    {item.summary && (
                      <p className="mt-2 text-sm leading-relaxed text-text-secondary">{leadSentence(item.summary)}</p>
                    )}
                    {item.publishedAt && (
                      <p className="mt-3 text-xs text-text-muted">
                        <TimeDisplay iso={item.publishedAt} />
                      </p>
                    )}
                  </TransitionLink>
                </RevealOnScroll>
              )
            })}
          </ol>
        )}

        {!!data && data.total > pageSize && (
          <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />
        )}
      </div>
    </PageLayout>
  )
}
