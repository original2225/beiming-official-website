/**
 * 投票广场 — /community/polls
 *
 * 2026-12-09 花蝉要的：投票既能挂在帖子上，也能单独发起。挂帖子的投票在帖子里看；
 * 独立投票没有帖子可挂，必须有个地方能被找到，否则发出去就是死链——这个页面就是为这个。
 *
 * 后端 `GET /community/polls` 默认只回 OPEN / CLOSED（DRAFT 是发起人没放出来的半成品），
 * 排序是「进行中优先、再按创建时间新→旧」，所以这里不再自己排。
 */

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Pagination } from '../../components/data-display/Pagination'
import { InkBanner } from '../../components/community/InkBanner'
import { InkStroke } from '../../components/common/InkStroke'
import { PollCard } from '../../components/community/PollCard'
import { useRequest } from '../../hooks/useRequest'
import { useAuth } from '../../hooks/useAuth'
import { getPolls, votePoll } from '../../api/modules/community'
import { toPoll, type CommunityPoll } from './communityAdapters'
import { ROUTES } from '../../constants/routes'
import { ApiError, type PageResult } from '../../types/api'

const PAGE_SIZE = 10

export function PollListPage() {
  const { isAuthenticated } = useAuth()
  const { data, loading, error, run } = useRequest<PageResult<unknown>>()
  const [page, setPage] = useState(1)
  const [busyId, setBusyId] = useState('')
  const [voteError, setVoteError] = useState('')

  const load = useCallback(
    () => run(() => getPolls({ page, pageSize: PAGE_SIZE }) as unknown as Promise<PageResult<unknown>>),
    [run, page],
  )

  useEffect(() => {
    void load()
  }, [load])

  // 列表里投票完就地更新那一条，不整页重拉——整页重拉会让滚动位置和分页跳。
  const handleVote = async (pollId: string, optionIds: string[], customText?: string) => {
    setVoteError('')
    setBusyId(pollId)
    try {
      const updated = await votePoll(pollId, optionIds, `vote-${pollId}-${Date.now()}`, customText)
      const next = toPoll(updated)
      if (next && data) {
        // useRequest 的 data 是只读快照，这里用 setState 的方式得走 run 的替换；
        // 为了不打乱分页，直接本地替换当前页里那一条。
        setLocalPolls((prev) => prev.map((item) => (item.pollId === pollId ? next : item)))
      }
    } catch (err) {
      setVoteError(err instanceof ApiError ? err.message : '投票失败，请稍后再试。')
    } finally {
      setBusyId('')
    }
  }

  // data 每次请求回来重建一次本地镜像，投票后的就地替换改的是这个镜像。
  const [localPolls, setLocalPolls] = useState<CommunityPoll[]>([])
  useEffect(() => {
    const items = (data?.items ?? []).map(toPoll).filter((item): item is CommunityPoll => item !== null)
    setLocalPolls(items)
  }, [data])

  const rawItems = data?.items ?? []
  const polls = localPolls
  const total = data?.total ?? 0

  return (
    <PageLayout variant="public">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <InkBanner title="投票" seal="票" subtitle="社区里正在进行的表决" />
        {isAuthenticated && (
          <Link
            to={ROUTES.NEW_POLL}
            className="inline-flex items-center gap-1.5 rounded-full border border-ochre/45 px-4 py-1.5 text-sm text-ochre transition-colors duration-200 hover:bg-ochre/10"
          >
            <Plus size={14} />
            发起投票
          </Link>
        )}
      </div>

      <InkStroke />

      {loading && rawItems.length === 0 && <LoadingState text="正在加载投票" />}

      {!loading && error && <ErrorState message="投票加载失败，请稍后重试。" onRetry={() => void load()} />}

      {!loading && !error && polls.length === 0 && (
        <EmptyState text={isAuthenticated ? '还没有进行中的投票，去发起一个。' : '还没有进行中的投票。'} />
      )}

      {voteError && <span className="text-xs text-cinnabar">{voteError}</span>}

      {polls.length > 0 && (
        <div className="flex flex-col gap-4">
          {polls.map((poll) => (
            <div key={poll.pollId} className="flex flex-col gap-2">
              <PollCard
                poll={poll}
                isAuthenticated={isAuthenticated}
                busy={busyId === poll.pollId}
                detailHref={ROUTES.POLL_DETAIL.replace(':pollId', poll.pollId)}
                onVote={(optionIds, customText) => handleVote(poll.pollId, optionIds, customText)}
                requireLogin={() => {
                  window.location.href = `${ROUTES.LOGIN}?next=${encodeURIComponent(ROUTES.POLLS)}`
                }}
              />
              {poll.postId && (
                <Link
                  to={`${ROUTES.POST.replace(':postId', poll.postId)}`}
                  className="self-start text-xs text-ochre hover:underline underline-offset-2"
                >
                  查看关联的帖子 →
                </Link>
              )}
            </div>
          ))}
        </div>
      )}

      {total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
      )}
    </PageLayout>
  )
}