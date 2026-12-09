/**
 * 指南中心 — 左目录 + 右侧宽卡（2026-12-04 花蝉定的 A 目录 + D 宽卡）
 *
 * 数据来自 `GET /guides/articles`（只返回当前用户可见的已发布条目）。
 * 一次取 100 条按分类成组：分页会把同一章拆到两页上，读者反而找不到顺序。
 * 搜索走接口的 `keyword`，不在本地过滤 —— 本地过滤只能命中已加载的这一页。
 *
 * 版式上跟详情页同一副骨架（左目录常驻），读者从列表点进文章不会"换了个站"。
 */
import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronRight, Search, X } from 'lucide-react'
import { TransitionLink } from '../../components/common/TransitionLink'
import { RevealOnScroll } from '../../lib/scrollMotion'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { GuideSun, GuideTide } from '../../components/guide/GuideWatermark'
import { GuideTitle } from '../../components/guide/GuideTitle'
import { type GuideMark } from '../../lib/guideTitle'
import { leadSentence } from '../../lib/leadText'
import { stripGuideMarks } from '../../lib/guideTitle'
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

/**
 * `2.4-玩家指南` 下 17 篇的显示编号：源仓库文件名用的是 `2.411 / 2.442 / 2.710` 这种
 * 把「目录号 + 组号 + 序号」挤成一串的写法，列表页直接 join('.') 会显示成 2.411、2.710，
 * 既看不出层级、又和 1.1 / 3.4.1 / 4.2 这些规整编号混在一起显得乱。
 * 这里按 Beiming-Docs 的目录顺序钉死为连续的 2.4.x（都在 2.4-玩家指南 文件夹下）：
 *   直系 10 篇 → 2.4.1~2.4.10；三个子文件夹「子服 / mod教程 / 插件介绍」的篇目按目录顺序接着连号
 *   （子服 2.4.11~12、mod 2.4.13~14、插件 2.4.15~16）；`2.710-服务器列表不亮` 也在玩家指南下 → 2.4.17。
 * 其余章节（1.x / 3.x / 4.x）本来就是规整层级编号，不覆盖。
 */
const ARTICLE_RANK_OVERRIDE: Record<string, number[]> = {
  'guide-vanilla-2-411-coding-allitems': [2, 4, 1],
  'guide-vanilla-2-412-logistics': [2, 4, 2],
  'guide-vanilla-2-413-pearl-cannon': [2, 4, 3],
  'guide-vanilla-2-414-void-exchange': [2, 4, 4],
  'guide-vanilla-2-415-fake-peace': [2, 4, 5],
  'guide-vanilla-2-416-project-plan': [2, 4, 6],
  'guide-vanilla-2-417-machine-coords': [2, 4, 7],
  'guide-vanilla-2-421-tiangong': [2, 4, 8],
  'guide-vanilla-2-431-bot-manage': [2, 4, 9],
  'guide-vanilla-2-432-whitelist-detail': [2, 4, 10],
  'guide-vanilla-2-441-subservers': [2, 4, 11],
  'guide-vanilla-2-442-switch-server': [2, 4, 12],
  'guide-vanilla-2-451-hotkeys': [2, 4, 13],
  'guide-vanilla-2-453-minihud': [2, 4, 14],
  'guide-vanilla-2-454-tweakeroo': [2, 4, 15],
  'guide-vanilla-2-455-litematica': [2, 4, 16],
  'guide-vanilla-2-456-carpet': [2, 4, 17],
  'guide-vanilla-2-452-mods': [2, 4, 18],
  'guide-vanilla-2-461-mcdr-plugin': [2, 4, 19],
  'guide-vanilla-2-462-datapack': [2, 4, 20],
  'guide-vanilla-2-710-cant-connect': [2, 4, 21],
}

function articleRank(slug: string): number[] {
  const override = ARTICLE_RANK_OVERRIDE[slug]
  if (override) return override
  // slug 形如 guide-vanilla-2-411-coding-allitems，取其中最长的一段数字串
  const m = /-(\d+-\d+(?:-\d+)?)(?:-|$)/.exec(slug)
  return m ? m[1].split('-').map(Number) : [999]
}

/**
 * `2-原版群组服 / 2.4-玩家指南` 下还有三级子目录（子服 / mod教程 / 插件介绍），
 * 源文档站的侧边栏是分组的。列表页给这些条目挂一个小标签，读者才知道 2.4.11 起换了个夹子。
 * 返回 null 表示不挂标签（直系条目，或 2.4 之外的其他章）。
 */
function subFolderLabel(rank: number[]): string | null {
  if (rank[0] !== 2 || rank[1] !== 4) return null
  const t = rank[2]
  if (t === undefined) return null
  if (t >= 1 && t <= 10) return '玩家指南'
  if (t === 11 || t === 12) return '子服'
  if (t >= 13 && t <= 18) return 'mod教程'
  if (t === 19 || t === 20) return '插件介绍'
  return null
}

/** 把一章的条目按子文件夹切成连续段；相邻同标签合并。 */
function splitBySubFolder(items: GuideSummary[]): { label: string | null; items: GuideSummary[] }[] {
  const out: { label: string | null; items: GuideSummary[] }[] = []
  for (const item of items) {
    const label = subFolderLabel(articleRank(item.slug))
    const last = out[out.length - 1]
    if (last && last.label === label) last.items.push(item)
    else out.push({ label, items: [item] })
  }
  return out
}

function compareRank(a: number[], b: number[]): number {
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    const x = a[i] ?? -1
    const y = b[i] ?? -1
    if (x !== y) return x - y
  }
  return 0
}

/** 分类名保持后端原文（「1-基本信息」）——数字表达章节顺序，去掉反而是信息损失。 */
function categoryLabel(name: string): string {
  return name
}

/**
 * 章节头用「大号章号 + 名称」两段排：37 篇平铺时，读者需要一个能抓住的锚点，
 * 光靠橙色小标题不够。数字从名称里拆出来单独放大，文字部分去掉 `1-` 前缀，
 * 信息一点没少（`1-基本信息` = 章号 1 + 名称「基本信息」）。
 */
function splitCategory(name: string): { no: string; label: string } {
  const m = /^(\d+(?:\.\d+)*)\s*[-－·]?\s*(.*)$/.exec(name.trim())
  if (!m) return { no: '', label: name }
  return { no: m[1], label: m[2] || name }
}

/** 每章一个图标：条目标题自带的 emoji 优先，没有的按所属章补，保证一列下来图标齐整。 */

/**
 * 按文章内容给图标（2026-12-04 花蝉定：A 为主、C 为辅）。
 * 章节图标是一整章一个样，七条并排就是七个同样的图；这里改成按标题里的
 * 动作词挑，下载、规则、备份、找人各认各的。
 */
function markForTitle(title: string): GuideMark {
  const t = stripGuideMarks(title)
  if (/备份|回滚|存档/.test(t)) return 'archive'
  if (/下载/.test(t) && /加速|多线程|速度/.test(t)) return 'zap'
  if (/下载|客户端/.test(t)) return 'download'
  if (/规则|准则|服规|守则|禁止/.test(t)) return 'ban'
  if (/Java|JVM|版本|兼容/.test(t)) return 'coffee'
  if (/地址|连接|群组|入群/.test(t)) return 'pin'
  if (/人员|成员|管理|谁/.test(t)) return 'users'
  if (/整合包|模组/.test(t)) return 'package'
  if (/服务器|群组服/.test(t)) return 'server'
  if (/申请|审核|白名单/.test(t)) return 'info'
  if (/教程|指南|说明/.test(t)) return 'book'
  return 'file'
}

interface Group {
  name: string
  items: GuideSummary[]
}

export function GuideListPage() {
  const [draft, setDraft] = useState('')
  const [keyword, setKeyword] = useState('')
  const [active, setActive] = useState<string>('')
  /** 左栏展开的章：点一级标题才展开，17 篇一列全铺进去读者会找不到北。 */
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const { data, loading, error, run } = useRequest<PageResult<GuideSummary>>()
  const sectionRefs = useRef(new Map<string, HTMLElement>())
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    run(() => getGuides({ page: 1, pageSize: PAGE_SIZE, keyword: keyword || undefined }))
  }, [run, keyword])

  /** 按分类归拢，分类之间按编号排，组内按文件编号排；置顶条目浮到组首。 */
  const groups = useMemo<Group[]>(() => {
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

  /**
   * 目录高亮：滚到哪一章就点亮哪一章。
   * 用 IntersectionObserver 而不是 scroll 事件 —— scroll 每次都要重算全部章节位置，
   * 22 篇的章节流下会掉帧。rootMargin 把判定线压到视口上部，感觉才跟得上。
   */
  useEffect(() => {
    if (groups.length === 0) return
    if (typeof IntersectionObserver === 'undefined') return
    setActive((current) => current || groups[0].name)

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)
        if (visible[0]) {
          const name = visible[0].target.getAttribute('data-group')
          if (name) setActive(name)
        }
      },
      { rootMargin: '-96px 0px -66% 0px', threshold: 0 },
    )

    for (const node of sectionRefs.current.values()) observer.observe(node)
    return () => observer.disconnect()
  }, [groups])

  const total = data?.total ?? 0

  const toggleChapter = (name: string) => {
    setExpanded((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })
  }

  const jumpTo = (name: string) => {
    setActive(name)
    sectionRefs.current.get(name)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const resetSearch = () => {
    setDraft('')
    setKeyword('')
  }

  return (
    <PageLayout variant="public">
      <div className="relative">
        <GuideSun />

        <div className="relative">
          <div className="mb-2 flex flex-wrap items-start justify-between gap-4">
            <h1 className="flex items-center gap-2 font-display text-2xl text-indigo">
              <Seal text="指" />
              指南中心
            </h1>
            {!loading && !error && (
              <span className="mt-2 text-xs text-text-muted">共 {total} 篇</span>
            )}
          </div>
          {/* 同上：粗墨痕换 1px 结构线，别让装饰比标题还重 */}
          <div className="mb-5 h-px w-full bg-[color:var(--guide-rule)]" />
        </div>

        <form
          role="search"
          className="relative mb-6 flex flex-wrap items-center gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            setKeyword(draft.trim())
          }}
        >
          {/* 放大镜和清除按钮都自己做：浏览器的原生件不吃主题色，深色底上是一块突兀的浅灰 */}
          <div className="relative w-full sm:w-80">
            <Search
              size={13}
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted"
            />
            <input
              ref={searchRef}
              type="search"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="搜索标题、正文或标签"
              aria-label="搜索指南"
              className="guide-search w-full border border-rim bg-transparent py-1.5 pl-8 pr-8 text-sm text-text-primary outline-none placeholder:text-text-muted focus:border-indigo"
            />
            {draft && (
              <button
                type="button"
                aria-label="清空搜索框"
                onClick={() => {
                  resetSearch()
                  searchRef.current?.focus()
                }}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 text-text-muted transition-colors hover:text-ochre"
              >
                <X size={12} />
              </button>
            )}
          </div>
          <button type="submit" className="btn-ink flex items-center gap-1 px-3 py-1.5 text-xs">
            <Search size={13} />
            搜索
          </button>
          {keyword && (
            <button
              type="button"
              onClick={resetSearch}
              className="text-xs text-ochre hover:text-indigo"
            >
              清除
            </button>
          )}
        </form>

        {/* 海面：夹在标题区和正文之间，纯装饰带，不参与布局高度以外的任何事 */}
        <GuideTide className="-mt-3 mb-7" />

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
                <button onClick={resetSearch} className="btn-ink-ghost px-3 py-1 text-xs">
                  清除搜索
                </button>
              ) : null
            }
          />
        )}

        {!loading && !error && groups.length > 0 && (
          <div className="relative grid gap-8 lg:grid-cols-[224px_minmax(0,1fr)] lg:gap-10">
            {/* 左：全书目录 */}
            <nav aria-label="指南目录" className="hidden lg:block">
              <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pr-1">
                <p className="mb-3 text-[10px] tracking-[0.18em] text-text-muted">全 书 目 录</p>
                <ul className="space-y-1">
                  {groups.map((group) => {
                    const on = group.name === active
                    const isOpen = expanded.has(group.name)
                    return (
                      <li key={group.name}>
                        <button
                          type="button"
                          onClick={() => {
                            toggleChapter(group.name)
                            jumpTo(group.name)
                          }}
                          aria-expanded={isOpen}
                          aria-current={on ? 'true' : undefined}
                          className={`flex w-full items-center gap-1.5 border-l-2 py-2 pl-2 pr-2 text-left text-[14px] transition-colors ${
                            on
                              ? 'border-ochre bg-gradient-to-r from-ochre/10 to-transparent text-ochre'
                              : 'border-transparent text-text-secondary hover:text-text-primary'
                          }`}
                        >
                          <ChevronRight
                            aria-hidden="true"
                            className={`h-3.5 w-3.5 shrink-0 transition-transform duration-200 ${isOpen ? 'rotate-90' : ''}`}
                          />
                          <span className="flex-1 truncate">{categoryLabel(group.name)}</span>
                          <span className="shrink-0 text-[10px] tabular-nums text-text-muted">
                            {group.items.length}
                          </span>
                        </button>
                        {isOpen && (
                          <ul className="mb-1 ml-[7px] space-y-0.5 border-l border-[color:var(--guide-rule)] pl-2.5">
                            {splitBySubFolder(group.items).map((seg, segIndex) => (
                              <Fragment key={seg.label ?? `nav-seg-${segIndex}`}>
                                {seg.label && (
                                  <li className="pt-1.5 text-[10px] tracking-[0.12em] text-ochre/70">
                                    {seg.label}
                                  </li>
                                )}
                                {seg.items.map((g) => {
                                  const rank = articleRank(g.slug)
                                  const num = rank[0] === 999 ? '' : rank.join('.')
                                  return (
                                    <li key={g.guideId}>
                                      <TransitionLink
                                        to={ROUTES.GUIDE_DETAIL.replace(':id', g.guideId)}
                                        state={{ title: g.title }}
                                        className="flex items-baseline gap-1.5 py-1.5 text-[13px] leading-snug text-text-secondary transition-colors hover:text-indigo"
                                      >
                                        {num && (
                                          <span className="shrink-0 text-[10px] tabular-nums text-text-muted">
                                            {num}
                                          </span>
                                        )}
                                        <span className="line-clamp-2">{stripGuideMarks(g.title)}</span>
                                      </TransitionLink>
                                    </li>
                                  )
                                })}
                              </Fragment>
                            ))}
                          </ul>
                        )}
                      </li>
                    )
                  })}
                </ul>
              </div>
            </nav>

            {/* 右：宽卡，一章一段 */}
            <div className="min-w-0 space-y-14">
              {groups.map((group) => {
                const { no, label } = splitCategory(group.name)
                return (
                <section
                  key={group.name}
                  id={`category-${group.name}`}
                  data-group={group.name}
                  ref={(node) => {
                    if (node) sectionRefs.current.set(group.name, node)
                    else sectionRefs.current.delete(group.name)
                  }}
                  className="scroll-mt-24"
                >
                  {/* 章节头：章号压大、名称收紧，底下一条实线把它和条目分开。
                      章与章之间拉到 56px，翻章的时候视线有停顿，不至于一路滑到底。 */}
                  <div className="mb-1 flex items-end gap-3 border-b border-[color:var(--guide-rule)] pb-2">
                    {no && (
                      <span
                        aria-hidden="true"
                        className="font-display text-[34px] leading-none text-ochre/60 tabular-nums"
                      >
                        {no}
                      </span>
                    )}
                    <h2 className="pb-0.5 font-display text-lg leading-none text-ochre">
                      {label}
                    </h2>
                    <span className="ml-auto pb-0.5 text-[10px] text-text-muted">
                      {group.items.length} 篇
                    </span>
                  </div>
                  <div>
                    {splitBySubFolder(group.items).map((seg, segIndex) => (
                      <Fragment key={seg.label ?? `seg-${segIndex}`}>
                        {seg.label && (
                          <p className="mt-6 mb-0.5 pl-14 text-[11px] font-medium tracking-[0.12em] text-ochre/70">
                            {seg.label}
                          </p>
                        )}
                        {seg.items.map((g) => {
                      const index = group.items.indexOf(g)
                      // 编号取自 slug（1.1 / 2.411 …）：条目前面有一个固定宽度的坐标，
                      // 眼睛才有地方落，不至于顺着一列同构的标题往下滑。
                      const rank = articleRank(g.slug)
                      const num = rank[0] === 999 ? '' : rank.join('.')
                      // C 只作用在每章第一条：整章都做成大卡反而没了主线
                      const isLead = index === 0
                      return (
                      // 同排错开 60ms：整列一起淡入会像「整页闪了一下」，错开才读得出是逐条进来。
                      // 长列表只对前 6 条给延迟，再往后延迟叠起来会让人等。
                      <RevealOnScroll key={g.guideId} delay={(index % 6) * 60}>
                      <TransitionLink
                        to={ROUTES.GUIDE_DETAIL.replace(':id', g.guideId)}
                        state={{ title: g.title }}
                        className={`group block min-h-[5.75rem] border-b border-[color:var(--guide-rule)] px-1 py-4 transition-colors hover:bg-ink/[0.03] ${
                          index === 0 ? 'border-t-0' : ''
                        }`}
                      >
                        <div className="flex max-w-[44rem] items-baseline justify-between gap-4">
                          <div className="flex min-w-0 items-baseline gap-3">
                            {num && (
                              <span
                                aria-hidden="true"
                                className="w-10 shrink-0 whitespace-nowrap text-[10px] tabular-nums text-text-muted"
                              >
                                {num}
                              </span>
                            )}
                            {/* 共享元素：这个标题会原地放大成详情页标题。名字带 guideId，一次只匹配被点的那条。 */}
                            <GuideTitle
                              raw={g.title}
                              fallbackMark={markForTitle(g.title)}
                              style={{ viewTransitionName: `guide-title-${g.guideId}` }}
                              className={`${isLead ? 'text-[19px] font-semibold leading-snug' : 'text-[15px] leading-snug'} text-text-primary transition-colors group-hover:text-indigo`}
                            />
                          </div>
                          <div className="flex shrink-0 items-baseline gap-2">
                            {g.pinned && (
                              <span className="border border-ochre/50 px-1.5 py-0.5 text-[10px] text-ochre">
                                置顶
                              </span>
                            )}
                            {/* 日期挪到标题同一行：单独一行会让每条多出一行灰字，
                                三十几条叠起来就是一片灰，看不出条目边界。 */}
                            <span className="hidden text-[10px] tabular-nums text-text-muted sm:inline">
                              <TimeDisplay iso={g.updatedAt} />
                            </span>
                          </div>
                        </div>
                        {g.summary && (
                          <p className={`${isLead ? 'mt-2 text-[13px]' : 'mt-1.5 text-xs'} max-w-[44rem] leading-relaxed text-text-secondary ${num ? 'pl-[3.25rem]' : ''}`}>
                            {leadSentence(g.summary)}
                          </p>
                        )}
                        <div className={`mt-1.5 flex max-w-[44rem] flex-wrap items-center gap-2 text-[10px] text-text-muted ${num ? 'pl-[3.25rem]' : ''}`}>
                          <span className="sm:hidden">
                            <TimeDisplay iso={g.updatedAt} />
                          </span>
                          {g.tags?.slice(0, 3).map((tag) => (
                            <span key={tag} className="border border-[color:var(--guide-rule)] px-1.5 py-0.5">
                              {tag}
                            </span>
                          ))}
                          {g.degraded && <span className="text-ochre">内容可能已过时</span>}
                        </div>
                      </TransitionLink>
                      </RevealOnScroll>
                      )
                        })}
                      </Fragment>
                    ))}
                  </div>
                </section>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </PageLayout>
  )
}
