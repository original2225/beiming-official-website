/**
 * 游玩记录页（2026-12-02 由「考勤积分」改写）。
 *
 * 花蝉的原话：「玩服务器又不是上班」——所以这一页不再有积分、流水、排名，
 * 只回答一个玩家真正想知道的问题：我在哪台服、什么时候进的、玩了多久。
 *
 * 数据由游戏服插件上报，官网只读：没有任何前端入口能写这张表。
 * 没有记录不是错误（新玩家第一眼看到「进服玩一次就有了」，不是红字）。
 */

import { useEffect, useMemo, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { getMyPlaySessions, type PlaySession, type PlaySessionsView } from '../../api/modules/account'

const PAGE_SIZE = 20

/** 秒 → 「3 小时 12 分」。不足一分钟直接给秒，别把 40 秒显示成「0 分钟」。 */
function formatDuration(seconds: number | null): string {
  if (seconds == null) return '进行中'
  if (seconds < 60) return `${seconds} 秒`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟`
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return rest === 0 ? `${hours} 小时` : `${hours} 小时 ${rest} 分`
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

function formatClock(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

function dayKeyOf(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

function dayLabelOf(key: string): string {
  const now = new Date()
  const today = dayKeyOf(now.toISOString())
  const yesterdayDate = new Date(now)
  yesterdayDate.setDate(yesterdayDate.getDate() - 1)
  if (key === today) return '今天'
  if (key === dayKeyOf(yesterdayDate.toISOString())) return '昨天'
  const [, month, day] = key.split('-')
  return `${Number(month)} 月 ${Number(day)} 日`
}

interface DayGroup {
  key: string
  label: string
  sessions: PlaySession[]
  totalSeconds: number
}

export function AttendancePage() {
  const [view, setView] = useState<PlaySessionsView | null>(null)
  const [sessions, setSessions] = useState<PlaySession[]>([])
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    getMyPlaySessions(1, PAGE_SIZE)
      .then((data) => {
        if (cancelled) return
        setView(data)
        setSessions(data.sessions)
        setError(null)
      })
      .catch((reason: unknown) => {
        if (cancelled) return
        setError(reason instanceof Error ? reason.message : '读取游玩记录失败')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const loadMore = () => {
    if (loadingMore || !view || sessions.length >= view.total) return
    const nextPage = Math.floor(sessions.length / PAGE_SIZE) + 1
    setLoadingMore(true)
    getMyPlaySessions(nextPage, PAGE_SIZE)
      .then((data) => {
        setSessions((previous) => {
          const seen = new Set(previous.map((item) => item.sessionId))
          return [...previous, ...data.sessions.filter((item) => !seen.has(item.sessionId))]
        })
      })
      .catch((reason: unknown) => {
        setError(reason instanceof Error ? reason.message : '加载更多失败')
      })
      .finally(() => setLoadingMore(false))
  }

  const groups = useMemo<DayGroup[]>(() => {
    const ordered: DayGroup[] = []
    const index = new Map<string, DayGroup>()
    for (const session of sessions) {
      const key = dayKeyOf(session.joinedAt)
      let group = index.get(key)
      if (!group) {
        group = { key, label: dayLabelOf(key), sessions: [], totalSeconds: 0 }
        index.set(key, group)
        ordered.push(group)
      }
      group.sessions.push(session)
      group.totalSeconds += session.durationSeconds ?? 0
    }
    return ordered
  }, [sessions])

  const summary = view?.summary
  const playingNow = summary?.playingNow ?? null

  return (
    <PageLayout variant="account">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="游" />
          <h1 className="font-display text-2xl text-indigo">游玩记录</h1>
        </div>
        <InkStroke />
      </div>

      {error && <div className="panel-ink p-4 mb-4 text-sm text-red-400">{error}</div>}

      {loading && <LoadingState />}

      {!loading && summary && (
        <>
          <div className="panel-ink p-5 mb-4">
            <div className="flex items-center gap-2 mb-1">
              <span
                className={
                  playingNow
                    ? 'inline-block w-2 h-2 rounded-full bg-emerald-400'
                    : 'inline-block w-2 h-2 rounded-full bg-text-muted'
                }
                aria-hidden
              />
              <span className="text-sm text-text-secondary">
                {playingNow
                  ? `正在 ${playingNow.serverName} 玩，${formatClock(playingNow.joinedAt)} 进的服`
                  : '当前不在线'}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-8 gap-y-2 mt-3">
              <div>
                <div className="text-xs text-text-muted">累计游玩</div>
                <div className="font-display text-lg text-ochre">{formatDuration(summary.totalSeconds)}</div>
              </div>
              <div>
                <div className="text-xs text-text-muted">场次</div>
                <div className="font-display text-lg text-indigo">{summary.sessionCount}</div>
              </div>
              <div>
                <div className="text-xs text-text-muted">最近一次</div>
                <div className="font-display text-lg text-text-primary">
                  {summary.lastPlayedAt ? dayLabelOf(dayKeyOf(summary.lastPlayedAt)) : '—'}
                </div>
              </div>
            </div>
          </div>

          {sessions.length === 0 && (
            <div className="panel-ink p-6 text-center">
              <p className="text-sm text-text-secondary">还没有游玩记录。</p>
              <p className="text-xs text-text-muted mt-1">进服玩一次，下线后这里就会出现那条记录。</p>
            </div>
          )}

          <div className="space-y-5">
            {groups.map((group) => (
              <section key={group.key}>
                <div className="flex items-baseline justify-between mb-2">
                  <h2 className="font-display text-sm text-ochre">{group.label}</h2>
                  {group.totalSeconds > 0 && (
                    <span className="text-xs text-text-muted">共 {formatDuration(group.totalSeconds)}</span>
                  )}
                </div>
                <ul className="space-y-2">
                  {group.sessions.map((session) => (
                    <li key={session.sessionId} className="panel-ink px-4 py-3 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <div className="text-sm text-text-primary truncate">{session.serverName}</div>
                        <div className="text-xs text-text-muted mt-0.5">
                          {formatClock(session.joinedAt)} → {session.leftAt ? formatClock(session.leftAt) : '在线中'}
                          {session.playerName ? ` · ${session.playerName}` : ''}
                        </div>
                      </div>
                      <div className="text-sm font-display text-indigo whitespace-nowrap">
                        {session.leftAt ? formatDuration(session.durationSeconds) : '在线中'}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>

          {sessions.length < (view?.total ?? 0) && (
            <div className="mt-4 text-center">
              <button
                type="button"
                onClick={loadMore}
                disabled={loadingMore}
                className="px-4 py-2 text-sm rounded-md border border-border-subtle text-text-secondary hover:text-text-primary disabled:opacity-50"
              >
                {loadingMore ? '加载中…' : '加载更多'}
              </button>
            </div>
          )}
        </>
      )}
    </PageLayout>
  )
}
