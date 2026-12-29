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
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { getCategories, getContentItems } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import { NOTICE_CATEGORY_PREFIX, categoriesOf, textOf } from '../../components/content/format'
import { cn } from '../../utils/cn'
import type { PageResult } from '../../types/api'
import { leadSentence } from '../../lib/leadText'
import { RevealOnScroll } from '../../lib/scrollMotion'
import { mainLunarText } from '../../lib/lunar'
import { ContentEditorDrawer } from '../../components/content/ContentEditorDrawer'
import { usePageMenu } from '../../hooks/usePageMenu'
import { usePermissions } from '../../hooks/usePermissions'
import { createAdminContent } from '../../api/modules/adminContent'
import type { MenuItem } from '../../components/context-menu/StationMenu'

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
  /** 右键「新建公告」 */
  const [createOpen, setCreateOpen] = useState(false)
  const [createBusy, setCreateBusy] = useState(false)
  const [createError, setCreateError] = useState<string | null>(null)
  const [createNotice, setCreateNotice] = useState<string | null>(null)
  const { hasRole } = usePermissions()
  // 「新建公告」走 POST /content/admin/items，后端只收 ADMIN/OWNER；用 HELPER 判会让 HELPERS
  // 看到入口却一点 403。hasRole('ADMIN') 是 >= ADMIN，即 ADMIN/OWNER。
  const canPublish = hasRole('ADMIN')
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

  /** 右键空白处给「新建公告」——只有能写内容的人才看得到。 */
  const pageMenu: MenuItem[] = canPublish
    ? [
        {
          kind: 'item',
          label: '新建公告',
          onSelect: () => {
            setCreateError(null)
            setCreateNotice(null)
            setCreateOpen(true)
          },
        },
      ]
    : []
  usePageMenu(pageMenu)

  /** 建的是草稿：发布要走后台的状态流转，页内不假装一步到位。 */
  const saveNewNotice = async (payload: {
    title: string
    summary: string
    body: string
    reason: string
    categoryId?: string
  }) => {
    setCreateBusy(true)
    setCreateError(null)
    try {
      await createAdminContent({
        type: 'ANNOUNCEMENT',
        slug: `notice-${Date.now()}`,
        title: payload.title.trim(),
        summary: payload.summary.trim(),
        body: payload.body,
        // 清空分类必须显式传 null（undefined 会被 JSON 丢掉，后端保留旧值）。
        categoryId: payload.categoryId || null,
        visibility: 'PUBLIC',
        reason: payload.reason.trim(),
      })
      setCreateOpen(false)
      setCreateNotice('公告已建好并审核通过（管理员免审），到详情页点「发布」即可上线。')
      setReloadKey((current) => current + 1)
    } catch (err) {
      setCreateError(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '新建失败')
          : '新建失败',
      )
    } finally {
      setCreateBusy(false)
    }
  }

  const chooseCategory = (next: string) => {
    if (next === categoryId) return
    setCategoryId(next)
    // 换分类必须回到第一页：停在第 3 页会看到空列表，用户会以为这个分类没有内容
    reset()
  }

  const items = data?.items ?? []
  const lead = items[0]
  const rest = items.slice(1)
  const tipItems = rest.filter((item) => /贴士|提醒|提示|规范|上限/.test(`${textOf(item.category)} ${item.title}`))
  const otherItems = rest.filter((item) => !tipItems.includes(item))
  const newsItems = otherItems.slice(0, 2)
  const lowerItems = otherItems.slice(2)
  const now = new Date()
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const lunarToday = mainLunarText(todayStr).text

  return (
    <PageLayout variant="public">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6">
          <div className="np-meta-bar">
            <span>北冥报 · {lunarToday}</span>
            <span>{todayStr}</span>
            <span>站点公告、维护安排与社区快讯</span>
          </div>
          <div className="np-masthead">
            <h1 className="flex items-center gap-3 font-display text-3xl tracking-[0.14em] text-text-primary sm:text-4xl">
              <Seal text="公" />
              北冥报
              <span className="font-sans text-xs font-normal tracking-[0.2em] text-text-muted">公告</span>
            </h1>
            <p className="text-xs tracking-[0.1em] text-text-muted">山水之间 · 正式发布栏</p>
          </div>
        </header>

        {!!categories.length && (
          <div role="group" aria-label="按分类筛选" className="mb-6 flex flex-wrap gap-2 border-b border-ink/10 pb-3">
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
        {!loading && !error && data && items.length === 0 && (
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

        {!loading && !error && lead && (
          <>
            <div className={cn('grid gap-0', (newsItems.length > 0 || tipItems.length > 0) ? 'lg:grid-cols-12' : 'grid-cols-1')}>
              <article className={cn('min-w-0', (newsItems.length > 0 || tipItems.length > 0) && 'lg:col-span-8 lg:border-r lg:border-ink/15 lg:pr-8')}>
                <span className="np-kicker">
                  {textOf(lead.category) || '头版通告'}
                </span>
                <TransitionLink to={`${ROUTES.ANNOUNCEMENTS}/${lead.contentId}`} state={{ title: lead.title }} className="group block">
                  <h2
                    style={{ viewTransitionName: `ann-title-${lead.contentId}` }}
                    className="font-display text-2xl leading-snug text-text-primary transition-colors group-hover:text-indigo sm:text-3xl"
                  >
                    {lead.title}
                  </h2>
                </TransitionLink>
                {lead.publishedAt && (
                  <p className="mt-2 text-xs text-text-muted">
                    <TimeDisplay iso={lead.publishedAt} />
                  </p>
                )}
                {lead.summary && (
                  <p className="mt-4 max-w-[68ch] text-[15px] leading-[1.85] text-text-secondary md:columns-2 md:gap-6">
                    {lead.summary}
                  </p>
                )}
                <div className="mt-5 flex items-center justify-between border-t border-dashed border-ink/20 pt-3">
                  <TransitionLink
                    to={`${ROUTES.ANNOUNCEMENTS}/${lead.contentId}`}
                    state={{ title: lead.title }}
                    className="text-sm font-medium text-indigo hover:underline"
                  >
                    阅读全文 →
                  </TransitionLink>
                </div>
              </article>

              {(newsItems.length > 0 || tipItems.length > 0) && (
                <aside className="mt-8 flex flex-col gap-6 lg:col-span-4 lg:mt-0 lg:pl-7">
                  {newsItems.length > 0 && (
                    <section>
                      <span className="np-kicker np-kicker--ochre">快讯与动态</span>
                      <ol className="divide-y divide-dashed divide-ink/15">
                        {newsItems.map((item) => (
                          <RevealOnScroll as="li" key={item.contentId} delay={40}>
                            <TransitionLink
                              to={`${ROUTES.ANNOUNCEMENTS}/${item.contentId}`}
                              state={{ title: item.title }}
                              className="group block py-3"
                            >
                              <div className="flex items-baseline justify-between gap-2 text-[11px] text-text-muted">
                                <span className="text-ochre">{textOf(item.category) || '公告'}</span>
                                {item.publishedAt && <TimeDisplay iso={item.publishedAt} />}
                              </div>
                              <h3
                                style={{ viewTransitionName: `ann-title-${item.contentId}` }}
                                className="mt-1 font-display text-base leading-snug text-text-primary transition-colors group-hover:text-indigo"
                              >
                                {item.title}
                              </h3>
                              {item.summary && (
                                <p className="mt-1 text-xs leading-relaxed text-text-secondary">{leadSentence(item.summary)}</p>
                              )}
                            </TransitionLink>
                          </RevealOnScroll>
                        ))}
                      </ol>
                    </section>
                  )}

                  {tipItems.length > 0 && (
                    <section className="np-tip-note">
                      <span className="np-kicker">提醒与小贴士</span>
                      <ul className="mt-1 space-y-2.5">
                        {tipItems.map((item) => (
                          <li key={item.contentId}>
                            <TransitionLink
                              to={`${ROUTES.ANNOUNCEMENTS}/${item.contentId}`}
                              state={{ title: item.title }}
                              className="group block"
                            >
                              <h3 className="text-[13px] font-semibold text-text-primary transition-colors group-hover:text-indigo">
                                {item.title}
                              </h3>
                              {item.summary && (
                                <p className="mt-0.5 text-xs leading-relaxed text-text-secondary">{leadSentence(item.summary)}</p>
                              )}
                            </TransitionLink>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </aside>
              )}
            </div>

            {lowerItems.length > 0 && (
              <section className="mt-8 border-t border-ink/70 pt-6">
                <span className="np-kicker np-kicker--indigo">更多通告</span>
                <ol className="mt-2 grid gap-x-8 gap-y-5 md:grid-cols-2 lg:grid-cols-3">
                  {lowerItems.map((item, i) => (
                    <RevealOnScroll as="li" key={item.contentId} delay={(i % 6) * 50} className="border-b border-ink/10 pb-4">
                      <TransitionLink
                        to={`${ROUTES.ANNOUNCEMENTS}/${item.contentId}`}
                        state={{ title: item.title }}
                        className="group block"
                      >
                        <div className="flex items-baseline justify-between gap-2 text-[11px] text-text-muted">
                          <span className="text-indigo">{textOf(item.category) || '公告'}</span>
                          {item.publishedAt && <TimeDisplay iso={item.publishedAt} />}
                        </div>
                        <h3
                          style={{ viewTransitionName: `ann-title-${item.contentId}` }}
                          className="mt-1 font-display text-base leading-snug text-text-primary transition-colors group-hover:text-indigo"
                        >
                          {item.title}
                        </h3>
                        {item.summary && (
                          <p className="mt-1.5 text-xs leading-relaxed text-text-secondary">{leadSentence(item.summary)}</p>
                        )}
                      </TransitionLink>
                    </RevealOnScroll>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}

        {!!data && data.total > pageSize && (
          <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />
        )}

        {createNotice && (
          <p className="mt-4 rounded-sm border border-jade/40 bg-jade/5 px-3 py-2 text-[12.5px] text-jade">
            {createNotice}
          </p>
        )}
      </div>

      {createOpen && (
        <ContentEditorDrawer
          title="新建公告"
          subtitle="管理员发布免审：建好就是已通过状态，再点「发布」才上线。"
          status="APPROVED"
          actions={[]}
          saveLabel="创建公告"
          showTransitions={false}
          busy={createBusy}
          error={createError}
          categoryOptions={categories.map((item) => ({ categoryId: item.categoryId, name: item.name }))}
          onClose={() => setCreateOpen(false)}
          onSave={(payload) => void saveNewNotice(payload)}
          onAction={() => undefined}
        />
      )}
    </PageLayout>
  )
}
