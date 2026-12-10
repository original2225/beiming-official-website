/**
 * 投票详情 — /community/polls/:pollId
 *
 * 为什么单独开一页：广场里一张卡装不下长标题和封面，分页一翻就找不回来，
 * 也没法把地址发给别人。独立投票需要一个稳定地址。
 *
 * 卡片本身（标题/封面/选项/投票交互/四态）全部复用 PollCard 的 detail 尺寸，
 * 这里只负责加载、404，以及「这是个什么投票」的上下文（时间、关联帖子）。
 */

import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { PollCard } from '../../components/community/PollCard'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { useAuth } from '../../hooks/useAuth'
import { getPoll, votePoll } from '../../api/modules/community'
import { toPoll, type CommunityPoll } from './communityAdapters'
import { ROUTES } from '../../constants/routes'
import { ApiError } from '../../types/api'

/**
 * 找不着的几种码都认：地址写错、投票被删、还是 DRAFT 没公开，对访客是同一件事。
 * 其余错误留着给重试按钮 —— 后端抽风和「这个投票不存在」不该长一个样。
 *
 * 49003 是实测出来的（`GET /community/polls/{id}` 对不存在的票回 404 + 49003），
 * 别只按 HTTP 404 猜：ApiError 只带业务码，不带 status。
 */
const MISSING_CODES = [404, 40400, 40401, 49003]

function isMissing(err: unknown): boolean {
  return err instanceof ApiError && MISSING_CODES.includes(err.code)
}

export function PollDetailPage() {
  const { pollId = '' } = useParams()
  const { isAuthenticated } = useAuth()
  const [poll, setPoll] = useState<CommunityPoll | null>(null)
  const [loading, setLoading] = useState(true)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const [voteError, setVoteError] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    if (!pollId) {
      setMissing(true)
      setLoading(false)
      return
    }
    setLoading(true)
    setError('')
    setMissing(false)
    try {
      const next = toPoll(await getPoll(pollId))
      if (next) setPoll(next)
      else setMissing(true)
    } catch (err) {
      if (isMissing(err)) setMissing(true)
      else setError(err instanceof ApiError ? err.message : '投票加载失败，请稍后再试。')
    } finally {
      setLoading(false)
    }
  }, [pollId])

  useEffect(() => {
    void load()
  }, [load])

  const handleVote = async (optionIds: string[], customText?: string) => {
    if (!poll) return
    setVoteError('')
    setBusy(true)
    try {
      const next = toPoll(
        await votePoll(poll.pollId, optionIds, `vote-${poll.pollId}-${Date.now()}`, customText),
      )
      if (next) setPoll(next)
    } catch (err) {
      setVoteError(err instanceof ApiError ? err.message : '投票失败，请稍后再试。')
    } finally {
      setBusy(false)
    }
  }

  const selfHref = poll ? ROUTES.POLL_DETAIL.replace(':pollId', poll.pollId) : ROUTES.POLLS

  return (
    <PageLayout variant="public">
      <Link
        to={ROUTES.POLLS}
        className="inline-flex items-center gap-1.5 text-xs text-text-muted transition-colors duration-200 hover:text-ochre"
      >
        <ArrowLeft size={13} />
        返回投票广场
      </Link>

      {loading && <LoadingState text="正在加载投票" />}

      {!loading && missing && <EmptyState text="没有找到这个投票，可能已被删除，或者还没公开。" />}

      {!loading && !missing && error && <ErrorState message={error} onRetry={() => void load()} />}

      {!loading && !missing && !error && poll && (
        <div className="flex flex-col gap-4">
          <PollCard
            poll={poll}
            size="detail"
            isAuthenticated={isAuthenticated}
            busy={busy}
            onVote={handleVote}
            requireLogin={() => {
              window.location.href = `${ROUTES.LOGIN}?next=${encodeURIComponent(selfHref)}`
            }}
          />

          {voteError && <span className="text-xs text-cinnabar">{voteError}</span>}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-text-muted">
            {poll.createdAt && (
              <span>
                发起于 <TimeDisplay iso={poll.createdAt} />
              </span>
            )}
            {poll.closesAt && (
              <span>
                截止 <TimeDisplay iso={poll.closesAt} />
              </span>
            )}
            {!poll.closesAt && poll.status === 'OPEN' && <span>不设截止时间</span>}
            {poll.postId && (
              <Link
                to={ROUTES.POST.replace(':postId', poll.postId)}
                className="text-ochre underline-offset-2 hover:underline"
              >
                这条投票挂在帖子里 →
              </Link>
            )}
          </div>
        </div>
      )}
    </PageLayout>
  )
}
