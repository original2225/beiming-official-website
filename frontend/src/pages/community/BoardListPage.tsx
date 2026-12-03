/**
 * 社区首页 — 板块列表
 *
 * 板块卡片需要「最新一帖标题」，但板块列表接口（GET /community/boards）
 * 只给 postCount / lastPostAt，不含帖子内容；该字段只在板块详情
 * （GET /community/boards/{id}）的 recentPosts 里。所以列表拿到板块后
 * 再并发补一次详情：数量与板块数同阶，并且用 allSettled 保证单个板块
 * 详情失败时不影响整页。
 */

import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Hash, LayoutGrid, Plus, Shield } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { getBoards } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { usePermissions } from '../../hooks/usePermissions'
import { toBoard, type CommunityBoard } from './communityAdapters'

async function loadBoards(): Promise<CommunityBoard[]> {
  // 2026-12-03：列表接口已经带上「最新一帖」，这里不再对每个板块补一次详情请求。
  // 原来 N 个板块要发 1+N 个请求，板块越多首屏越慢，而且任何一个详情失败都得降级兜底。
  const raw = await getBoards()
  return raw
    .map(toBoard)
    .filter((board): board is CommunityBoard => board !== null)
}

export function BoardListPage() {
  const { data, loading, error, run } = useRequest<CommunityBoard[]>()

  useEffect(() => {
    run(loadBoards)
  }, [run])

  const boards = data ?? []
  const totalPosts = boards.reduce((sum, board) => sum + board.postCount, 0)
  // 管理台只对 HELPER+ 显示，普通成员看不到这个入口
  const { hasRole } = usePermissions()
  const canModerate = hasRole('HELPER')

  return (
    <PageLayout variant="public">
      <InkBanner
        title="社区"
        seal="社"
        subtitle="浏览板块，参与讨论，分享你的 Minecraft 见闻。"
        action={
          <div className="flex items-center gap-2 self-start">
            {canModerate && (
              <Link
                to={ROUTES.COMMUNITY_MODERATION}
                className="btn-ink-ghost text-xs inline-flex items-center gap-2"
              >
                <Shield size={14} />
                管理台
              </Link>
            )}
            <Link
              to={ROUTES.TOPICS}
              className="btn-ink-ghost text-xs inline-flex items-center gap-2"
            >
              <Hash size={14} />
              话题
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

      {loading && <LoadingState text="正在加载板块" />}

      {!loading && error && (
        <ErrorState message="板块加载失败，请稍后重试。" onRetry={() => run(loadBoards)} />
      )}

      {!loading && !error && boards.length === 0 && (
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
      )}

      {!loading && !error && boards.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {boards.map((board) => (
              <Link
                key={board.boardId}
                to={ROUTES.BOARD.replace(':boardId', board.boardId)}
                className="group flex flex-col gap-3 p-4 panel-glass rim-light border-l-4 border-l-indigo/30 hover:border-l-indigo transition-all"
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
            ))}
          </div>

          {/* 社区数据：今日发帖没有对应接口，只展示能从板块列表如实汇总的总帖数。 */}
          <section className="mt-8 panel-glass px-4 py-3 flex flex-wrap items-center gap-x-8 gap-y-2 text-xs text-text-muted">
            <span className="font-display text-text-secondary tracking-wider">社区数据</span>
            <span>
              板块 <span className="text-text-primary">{boards.length}</span>
            </span>
            <span>
              总帖数 <span className="text-text-primary">{totalPosts}</span>
            </span>
          </section>
        </>
      )}
    </PageLayout>
  )
}
