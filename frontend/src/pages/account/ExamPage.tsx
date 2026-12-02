/**
 * 考核页（2026-12-02 花蝉定）：
 *   - 所有人：自己的考核记录 + 注册记录
 *   - 阅卷人（OWNER / ADMIN / HELPER）：额外一段「待批阅的新人试卷」
 *
 * 数据都来自真接口：自己的走 `/exams/me/sessions`，待批阅走 `/exams/admin/sessions`
 * 按状态过滤。这里**不造任何示例数据**——没记录就显示空状态。
 */

import { useEffect } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { StatusBadge } from '../../components/data-display/StatusBadge'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { getAdminExamSessions, getMyExamSessions } from '../../api/modules/account'
import type { ExamSessionPage, ExamSessionView } from '../../types/view-models'

/** 需要人工批改的两个状态：初次交卷待阅 / 补交后待阅。 */
const PENDING_STATUSES = ['PENDING_MANUAL_REVIEW', 'SUPPLEMENT_SUBMITTED'] as const

function SessionRow({ session, showCandidate }: { session: ExamSessionView; showCandidate?: boolean }) {
  return (
    <div className="panel-ink p-3 mb-2 flex items-center justify-between">
      <div className="min-w-0">
        <p className="truncate text-sm text-text-primary">
          {showCandidate && session.displayNameSnapshot ? `${session.displayNameSnapshot} · ` : ''}
          {session.title ?? session.direction ?? '考试'}
        </p>
        <p className="text-xs text-text-muted">
          <TimeDisplay iso={session.createdAt} />
        </p>
      </div>
      <StatusBadge status={session.status ?? 'DRAFT'} />
    </div>
  )
}

export function ExamPage() {
  const user = useCurrentUser()
  const isReviewer = user?.role === 'OWNER' || user?.role === 'ADMIN' || user?.role === 'HELPER'

  const { data, loading, run } = useRequest<ExamSessionPage>()
  const { data: pending, loading: pendingLoading, run: runPending } = useRequest<ExamSessionPage>()

  useEffect(() => { run(() => getMyExamSessions()) }, [run])

  useEffect(() => {
    if (!isReviewer) return
    runPending(async () => {
      const pages = await Promise.all(
        PENDING_STATUSES.map((status) => getAdminExamSessions({ status, pageSize: 20 })),
      )
      const items = pages.flatMap((page) => page?.items ?? [])
      return { ...(pages[0] as ExamSessionPage), items }
    })
  }, [isReviewer, runPending])

  return (
    <PageLayout variant="account">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="考" />
          <h1 className="font-display text-2xl text-indigo">考核</h1>
        </div>
        <InkStroke />
        <p className="mt-3 text-xs text-text-secondary">这里记录你的入服考核进度与批阅结果。</p>
      </div>

      <section className="panel-ink p-4 mb-4">
        <h2 className="font-display text-sm text-ochre">注册记录</h2>
        <dl className="mt-2 divide-y divide-ink/10 text-sm">
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-text-muted">账号 ID</dt>
            <dd className="font-mono text-xs text-text-primary">{user?.publicId || user?.userId || '—'}</dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-text-muted">注册时间</dt>
            <dd className="text-text-primary">
              {user?.createdAt ? <TimeDisplay iso={user.createdAt} /> : '—'}
            </dd>
          </div>
          <div className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-text-muted">当前身份</dt>
            <dd className="text-text-primary">{user?.role ?? '—'}</dd>
          </div>
        </dl>
      </section>

      <section className="mb-4">
        <h2 className="mb-2 font-display text-sm text-ochre">我的考核记录</h2>
        {loading && <LoadingState />}
        {!loading && !data?.items?.length && <EmptyState text="暂无考试记录" />}
        {data?.items?.map((s) => <SessionRow key={s.sessionId} session={s} />)}
      </section>

      {isReviewer && (
        <section>
          <h2 className="mb-2 font-display text-sm text-ochre">
            待批阅的新人试卷{pending?.items?.length ? `（${pending.items.length}）` : ''}
          </h2>
          {pendingLoading && <LoadingState />}
          {!pendingLoading && !pending?.items?.length && <EmptyState text="没有待批阅的试卷" />}
          {pending?.items?.map((s) => <SessionRow key={s.sessionId} session={s} showCandidate />)}
        </section>
      )}
    </PageLayout>
  )
}
