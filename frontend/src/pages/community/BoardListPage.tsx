/**
 * 社区首页 — 板块列表
 *
 * 板块卡片需要「最新一帖标题」，但板块列表接口（GET /community/boards）
 * 只给 postCount / lastPostAt，不含帖子内容；该字段只在板块详情
 * （GET /community/boards/{id}）的 recentPosts 里。所以列表拿到板块后
 * 再并发补一次详情：数量与板块数同阶，并且用 allSettled 保证单个板块
 * 详情失败时不影响整页。
 */

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Hash, LayoutGrid, Plus, Search, Shield, Vote, X } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { getBoards } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { usePermissions } from '../../hooks/usePermissions'
import { usePageMenu } from '../../hooks/usePageMenu'
import type { MenuItem } from '../../components/context-menu/StationMenu'
import { toBoard, type CommunityBoard } from './communityAdapters'
import { RevealOnScroll } from '../../lib/scrollMotion'

/** 后端 publicBoards 的 sort 白名单。 */
type BoardSort = 'sortOrder_asc' | 'lastPostAt_desc' | 'postCount_desc' | 'createdAt_desc'

const BOARD_SORT_LABELS: Record<BoardSort, string> = {
  sortOrder_asc: '默认顺序',
  lastPostAt_desc: '最近活跃',
  postCount_desc: '帖子最多',
  createdAt_desc: '最新建立',
}

async function loadBoards(params: { keyword?: string; sort?: string }): Promise<CommunityBoard[]> {
  // 2026-12-03：列表接口已经带上「最新一帖」，这里不再对每个板块补一次详情请求。
  // 原来 N 个板块要发 1+N 个请求，板块越多首屏越慢，而且任何一个详情失败都得降级兜底。
  //
  // 2026-12-08：`keyword`（名称 / slug 双匹配，忽略大小写）与四种 `sort`
  // 现在都真生效 —— 后端 publicBoards 原来只校验 sort 白名单、排序写死 sortOrder，
  // 当天一并改成按 sortKey 排，否则前端传了也是摆设。
  const raw = await getBoards(params)
  return raw
    .map(toBoard)
    .filter((board): board is CommunityBoard => board !== null)
}

export function BoardListPage() {
  const { data, loading, error, run } = useRequest<CommunityBoard[]>()
  const [keyword, setKeyword] = useState('')
  const [keywordDraft, setKeywordDraft] = useState('')
  const [sort, setSort] = useState<BoardSort>('sortOrder_asc')

  useEffect(() => {
    run(() => loadBoards({ keyword: keyword || undefined, sort }))
  }, [run, keyword, sort])

  const boards = data ?? []
  const totalPosts = boards.reduce((sum, board) => sum + board.postCount, 0)
  // 管理台只对 HELPER+ 显示，普通成员看不到这个入口
  const { hasRole, user } = usePermissions()
  const canModerate = hasRole('HELPER')
  // 建板块要 ADMIN/OWNER（后端 POST 只放这两档），和「管理台」（HELPER 就能进）分开。
  const canCreateBoard = hasRole('ADMIN')
  const navigate = useNavigate()

  /**
   * 右键空白处：发帖是所有人，建板块 ADMIN+。
   * 板块/话题的创建端点只在后台（/community/admin/boards），这里给的是跳转，不假装能就地建。
   */
  const pageMenu: MenuItem[] = user
    ? [
        { kind: 'item', label: '发帖', onSelect: () => navigate(ROUTES.NEW_POST) },
        ...(canCreateBoard
          ? ([
              { kind: 'item', label: '新建板块', onSelect: () => navigate(ROUTES.ADMIN_BOARDS) },
              { kind: 'item', label: '发起投票', onSelect: () => navigate(ROUTES.NEW_POLL) },
            ] as MenuItem[])
          : []),
      ]
    : []
  usePageMenu(pageMenu)

  const submitKeyword = () => setKeyword(keywordDraft.trim())
  const clearKeyword = () => {
    setKeywordDraft('')
    setKeyword('')
  }

  return (
    <PageLayout variant="public">
      <InkBanner
        title="社区"
        seal="社"
        subtitle="浏览板块，参与讨论，分享你的 Minecraft 见闻。"
        action={
          <div className="flex flex-wrap items-center gap-2 self-start">
            {canModerate && (
              <Link
                to={ROUTES.COMMUNITY_MODERATION}
                className="btn-ink-ghost text-xs inline-flex items-center gap-2"
              >
                <Shield size={14} />
                管理台
              </Link>
            )}
            {/* 建板块的入口：2026-12-08 花蝉问「社区的新建板块怎么还没实现」——
                功能早在 /admin/boards，但社区页只挂了「管理台」（管帖子/评论），
                管理员在这里找不到建板块的路径。ADMIN+ 才显示（后端 POST 只放 ADMIN/OWNER）。 */}
            {canCreateBoard && (
              <Link
                to={ROUTES.ADMIN_BOARDS}
                className="btn-ink-ghost text-xs inline-flex items-center gap-2"
              >
                <Plus size={14} />
                新建板块
              </Link>
            )}
            <Link
              to={ROUTES.TOPICS}
              className="btn-ink-ghost text-xs inline-flex items-center gap-2"
            >
              <Hash size={14} />
              话题
            </Link>
            {/* 2026-12-10 花蝉：投票要有自己在社区里的入口，不能只藏在帖子详情里。
                两个入口分开 —— 「投票」看广场（游客也能看），「发起投票」直接建。 */}
            <Link
              to={ROUTES.POLLS}
              className="btn-ink-ghost text-xs inline-flex items-center gap-2"
            >
              <Vote size={14} />
              投票
            </Link>
            <Link
              to={ROUTES.NEW_POLL}
              className="btn-ink-ghost text-xs inline-flex items-center gap-2"
            >
              <Plus size={14} />
              发起投票
            </Link>
            <Link
              to={ROUTES.NEW_POST}
              className="btn-ink text-xs inline-flex items-center gap-2"
            >
              <Plus size={14} />
              发帖
            </Link>
          </div>
        }
      />

      {/* 板块搜索：走后端 keyword（名称 / slug 双匹配）。板块多了才看得出用处，
          但现在就摆上，比日后被人问「为什么社区不能搜」好。 */}
      <form
        className="mb-4 flex items-center gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          submitKeyword()
        }}
      >
        <label htmlFor="board-keyword" className="sr-only">
          搜索板块
        </label>
        <input
          id="board-keyword"
          type="search"
          value={keywordDraft}
          onChange={(event) => setKeywordDraft(event.target.value)}
          placeholder="搜索板块名称"
          maxLength={40}
          className="h-8 w-56 rounded-sm border border-rim bg-transparent px-2.5 text-xs text-text-primary placeholder:text-text-muted focus:outline-none focus-visible:border-indigo"
        />
        <button
          type="submit"
          className="inline-flex h-8 items-center gap-1.5 rounded-sm border border-rim px-3 text-xs text-text-muted transition-colors hover:border-indigo hover:text-indigo"
        >
          <Search size={13} />
          搜索
        </button>
        {keyword && (
          <button
            type="button"
            onClick={clearKeyword}
            className="inline-flex items-center gap-1 text-xs text-text-muted transition-colors hover:text-ochre"
          >
            <X size={12} />
            清除
          </button>
        )}
      </form>

      {/* 排序：板块多起来才有意义（现在只有 1 个），但接口四种排序都真生效了，
          摆出来让「能不能排」这件事可见。 */}
      <div className="mb-4 flex flex-wrap items-center gap-1" role="group" aria-label="板块排序">
        {(Object.keys(BOARD_SORT_LABELS) as BoardSort[]).map((mode) => (
          <button
            key={mode}
            type="button"
            onClick={() => setSort(mode)}
            aria-pressed={sort === mode}
            className={`text-xs px-3 py-1 border transition-colors ${
              sort === mode
                ? 'border-indigo text-indigo bg-indigo/15'
                : 'border-rim text-text-muted hover:text-text-secondary'
            }`}
          >
            {BOARD_SORT_LABELS[mode]}
          </button>
        ))}
      </div>

      {/* 骨架（2026-12-08）：原来只有一行「正在加载板块」，四列网格突然长出内容会跳一下。
          按真实卡片的骨相铺 4 块，加载完原位替换。 */}
      {loading && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5" aria-hidden="true">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="panel-glass animate-pulse p-4">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-md bg-ink/10" />
                <div className="h-4 w-24 rounded-sm bg-ink/10" />
              </div>
              <div className="mt-4 h-3 w-full rounded-sm bg-ink/[0.07]" />
              <div className="mt-2 h-3 w-2/3 rounded-sm bg-ink/[0.07]" />
              <div className="mt-6 h-3 w-1/3 rounded-sm bg-ink/[0.07]" />
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <ErrorState
          message="板块加载失败，请稍后重试。"
          onRetry={() => run(() => loadBoards({ keyword: keyword || undefined, sort }))}
        />
      )}

      {!loading && !error && boards.length === 0 && (keyword ? (
        <EmptyState
          title="没有匹配的板块"
          text={`没有名称或地址包含「${keyword}」的板块，换个词试试。`}
          action={
            <button type="button" onClick={clearKeyword} className="btn-ink-ghost text-xs mt-2">
              清除搜索
            </button>
          }
        />
      ) : (
        <EmptyState
          title="暂无板块"
          text="社区尚未开放板块。"
          action={
            <Link
              to={ROUTES.NEW_POST}
              className="btn-ink text-xs inline-flex items-center gap-2 mt-2"
            >
              <Plus size={14} />
              发布帖子
            </Link>
          }
        />
      ))}

      {!loading && !error && boards.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {boards.map((board, i) => (
              <RevealOnScroll key={board.boardId} delay={(i % 4) * 60}>
              <Link
                to={ROUTES.BOARD.replace(':boardId', board.boardId)}
                className="group flex flex-col gap-3 p-4 panel-glass rim-light border-[color:var(--color-paper-line-strong)] border-l-4 border-l-indigo/30 hover:border-l-indigo"
              >
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-indigo/15 text-indigo rounded-md">
                    <LayoutGrid size={20} strokeWidth={2.5} />
                  </div>
                  <h2 className="font-display text-base text-text-primary group-hover:text-indigo transition-colors truncate">
                    {board.name}
                  </h2>
                </div>

                <p className="text-xs text-text-secondary line-clamp-2 min-h-[2rem]">
                  {board.description ?? '暂无简介'}
                </p>

                <div className="text-xs text-text-muted">
                  <span className="text-text-muted">最新：</span>
                  {board.latestPostTitle ? (
                    <span className="text-text-secondary line-clamp-1">{board.latestPostTitle}</span>
                  ) : (
                    <span>暂无帖子</span>
                  )}
                </div>

                <div className="mt-auto pt-2 border-t border-rim flex items-center justify-between text-xs text-text-muted">
                  <span>帖子 {board.postCount}</span>
                  <span className="flex items-center gap-1">
                    {board.lastPostAt ? '最后活跃' : '最新发帖'}
                    {board.lastPostAt ? (
                      <TimeDisplay iso={board.lastPostAt} />
                    ) : board.latestPostAt ? (
                      <TimeDisplay iso={board.latestPostAt} />
                    ) : (
                      <span>暂无</span>
                    )}
                  </span>
                </div>
              </Link>
              </RevealOnScroll>
            ))}
          </div>

          {/* 稀疏态（2026-12-08）：库里只有 1 个板块 1 帖，是真数据，不灌假数据。
              用一句如实的说明把空位讲清楚，比留一大片空白让人以为没加载出来好。 */}
          {boards.length < 4 && (
            <p className="mt-5 px-1 text-xs leading-relaxed text-text-muted">
              目前只有 {boards.length} 个板块，内容还在积累。想先聊点什么，可以直接发帖。
            </p>
          )}

          {/* 社区数据：今日发帖没有对应接口，只展示能从板块列表如实汇总的总帖数。
              2026-12-08：原来整条都是 12px 灰字，标签和数字一样重，看不出层级。
              标签退成小字、数字提到 h4 级书法字，一眼能读到「1」。 */}
          <section className="mt-8 panel-glass px-5 py-4 flex flex-wrap items-center gap-x-10 gap-y-3 border-[color:var(--color-paper-line)]">
            <span className="font-display text-[11px] tracking-[0.22em] text-text-muted">社区数据</span>
            <span className="flex items-baseline gap-2 text-xs text-text-secondary">
              板块 <span className="font-display text-h4 tabular-nums text-ochre">{boards.length}</span>
            </span>
            <span className="flex items-baseline gap-2 text-xs text-text-secondary">
              总帖数 <span className="font-display text-h4 tabular-nums text-ochre">{totalPosts}</span>
            </span>
          </section>
        </>
      )}
    </PageLayout>
  )
}
