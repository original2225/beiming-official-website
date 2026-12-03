/**
 * 考核页（2026-12-02）：
 *   - 所有人：自己的考核记录 + 注册记录
 *   - 阅卷人（OWNER / ADMIN / HELPER）：额外一段「待批阅的新人试卷」
 *   - ADMIN / OWNER：点开待批阅试卷可以打分、写评语、提交阅卷结果
 *
 * 数据都来自真接口：自己的走 `/exams/me/sessions`，待批阅走 `/exams/admin/sessions`，
 * 阅卷详情走 `/exams/admin/sessions/{id}`，提交走 `.../manual-review`。
 * 这里**不造任何示例数据**——没记录就显示空状态。
 *
 * 权限差异：后端 manual-review 只放行 ADMIN、OWNER。HELPER 能看试卷但不能提交，
 * 界面照实写成只读，不给一个点了必然 403 的按钮。
 */

import { useEffect, useMemo, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import {
  getAdminExamSession,
  getAdminExamSessions,
  getMyExamSessions,
  manualReviewExam,
} from '../../api/modules/account'
import { describeApiError } from '../../api/errorMessages'
import { EXAM_STATUS_LABELS, EXAM_STATUS_TONE } from '../../constants/admission'
import { ApiError } from '../../types/api'
import type {
  ExamAnswerView,
  ExamQuestionView,
  ExamSessionDetailView,
  ExamSessionPage,
  ExamSessionView,
  ExamStatus,
} from '../../types/view-models'

/** 需要人工批改的两个状态：初次交卷待阅 / 补交后待阅。 */
const PENDING_STATUSES = ['PENDING_MANUAL_REVIEW', 'SUPPLEMENT_SUBMITTED'] as const

const QUESTION_TYPE_LABELS: Record<string, string> = {
  SINGLE_CHOICE: '单选',
  MULTIPLE_CHOICE: '多选',
  TRUE_FALSE: '判断',
  SHORT_TEXT: '简答',
}

function StatusPill({ status }: { status?: ExamStatus }) {
  if (!status) return null
  return (
    <span className={`shrink-0 rounded-sm px-2 py-0.5 text-[11px] ${EXAM_STATUS_TONE[status]}`}>
      {EXAM_STATUS_LABELS[status]}
    </span>
  )
}

function SessionRow({ session, showCandidate, onReview }: {
  session: ExamSessionView
  showCandidate?: boolean
  onReview?: () => void
}) {
  const score = session.scoreSummary
  return (
    <div className="panel-ink p-3 mb-2 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm text-text-primary">
          {showCandidate && session.displayNameSnapshot ? `${session.displayNameSnapshot} · ` : ''}
          {session.title ?? session.direction ?? '考试'}
        </p>
        <p className="text-xs text-text-muted">
          <TimeDisplay iso={session.createdAt} />
          {score?.totalScore != null
            ? <> · 总分 {score.totalScore}{score.passScore != null ? ` / 及格 ${score.passScore}` : ''}</>
            : null}
        </p>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <StatusPill status={session.status} />
        {onReview && (
          <button
            type="button"
            onClick={onReview}
            className="rounded-full bg-ochre/12 px-3 py-1 text-xs text-ochre transition-colors hover:bg-ochre/20"
          >
            批阅
          </button>
        )}
      </div>
    </div>
  )
}

function optionText(question: ExamQuestionView, optionId?: string): string {
  const option = question.options?.find((item) => item.optionId === optionId)
  return option?.text ?? optionId ?? ''
}

function answerText(answer?: ExamAnswerView): string {
  if (!answer) return '未作答'
  if (answer.textAnswer) return answer.textAnswer
  if (answer.selectedOptionIds?.length) return answer.selectedOptionIds.join('、')
  return '未作答'
}

/** 客观题判定：选项集合完全一致才算得分，与后端 score() 的口径一致。 */
function objectiveCorrect(question: ExamQuestionView, answer?: ExamAnswerView): boolean {
  const selected = new Set(answer?.selectedOptionIds ?? [])
  const correct = new Set(question.correctOptionIds ?? [])
  if (selected.size !== correct.size) return false
  for (const option of selected) {
    if (!correct.has(option)) return false
  }
  return true
}

export function ExamPage() {
  const user = useCurrentUser()
  const isReviewer = user?.role === 'OWNER' || user?.role === 'ADMIN' || user?.role === 'HELPER'
  // 后端只允许 ADMIN / OWNER 提交阅卷；HELPER 可以看，不能打分。
  const canReview = user?.role === 'OWNER' || user?.role === 'ADMIN'

  const { data, loading, run } = useRequest<ExamSessionPage>()
  const { data: pending, loading: pendingLoading, run: runPending } = useRequest<ExamSessionPage>()

  const [reviewTargetId, setReviewTargetId] = useState<string | null>(null)
  const [reviewDetail, setReviewDetail] = useState<ExamSessionDetailView | null>(null)
  const [reviewLoading, setReviewLoading] = useState(false)
  const [reviewError, setReviewError] = useState('')
  const [scores, setScores] = useState<Record<string, string>>({})
  const [reviewResult, setReviewResult] = useState<'PASSED' | 'FAILED'>('PASSED')
  const [publicComment, setPublicComment] = useState('')
  const [internalNote, setInternalNote] = useState('')
  const [reviewActionError, setReviewActionError] = useState('')
  const [reviewSubmitting, setReviewSubmitting] = useState(false)
  const [reviewFeedback, setReviewFeedback] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null)

  useEffect(() => { run(() => getMyExamSessions()) }, [run])

  const loadPending = () => runPending(async () => {
    // 2026-12-03：后端 adminSessions 的 status 支持逗号分隔多值，一次就拿全两个状态。
    // 原来并发查两次、每状态 20 条再合并 —— 待阅卷超过 40 份时，更早提交的那批
    // 会永远排在后面看不见，而漏掉的正是等着人批的卷子。
    // pageSize 从 20 提到 50：好几天堆积的阅卷队列 20 条明显不够一屏。
    return getAdminExamSessions({ status: PENDING_STATUSES.join(','), pageSize: 50 })
  })

  useEffect(() => {
    if (!isReviewer) return
    void loadPending()
    // loadPending 只依赖 runPending，runPending 是稳定的 useCallback。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReviewer, runPending])

  const openReview = async (sessionId: string) => {
    setReviewTargetId(sessionId)
    setReviewDetail(null)
    setReviewError('')
    setScores({})
    setReviewResult('PASSED')
    setPublicComment('')
    setInternalNote('')
    setReviewActionError('')
    setReviewFeedback(null)
    setReviewLoading(true)
    try {
      const detail = await getAdminExamSession(sessionId)
      setReviewDetail(detail)
    } catch (e) {
      setReviewError(e instanceof ApiError ? describeApiError(e.code, e.message) : '试卷加载失败，请稍后重试。')
    } finally {
      setReviewLoading(false)
    }
  }

  const closeReview = () => {
    setReviewTargetId(null)
    setReviewDetail(null)
    setReviewError('')
    setReviewActionError('')
  }

  const questions = reviewDetail?.paper?.questions ?? []
  const shortQuestions = questions.filter((question) => question.type === 'SHORT_TEXT')
  const answerMap = useMemo(
    () => new Map((reviewDetail?.answerSheet?.answers ?? []).map((answer) => [answer.questionId, answer])),
    [reviewDetail],
  )

  const objectiveScore = reviewDetail?.scoreSummary?.objectiveScore ?? 0
  const manualTotal = shortQuestions.reduce((sum, question) => {
    const raw = scores[question.questionId]
    const value = raw === undefined || raw === '' ? 0 : Number(raw)
    return sum + (Number.isFinite(value) ? value : 0)
  }, 0)
  const totalScore = objectiveScore + manualTotal
  const passScore = reviewDetail?.scoreSummary?.passScore ?? null

  const scoreInvalid = shortQuestions.some((question) => {
    const raw = scores[question.questionId]
    if (raw === undefined || raw === '') return true
    const value = Number(raw)
    return !Number.isFinite(value) || value < 0 || value > (question.score ?? 0)
  })

  const submitReview = async () => {
    if (!reviewDetail) return
    if (shortQuestions.length === 0) {
      setReviewActionError('本卷没有需要人工评分的题目，无法提交阅卷。')
      return
    }
    if (scoreInvalid) {
      setReviewActionError('请为每道简答题打出 0 到该题满分之间的整数分。')
      return
    }
    if (!publicComment.trim()) {
      setReviewActionError('请填写评语，考生可以看到这段内容。')
      return
    }
    setReviewSubmitting(true)
    setReviewActionError('')
    try {
      const updated = await manualReviewExam(reviewDetail.sessionId, {
        result: reviewResult,
        publicComment: publicComment.trim(),
        manualScores: shortQuestions.map((question) => ({
          questionId: question.questionId,
          score: Number(scores[question.questionId]),
        })),
        internalNote: internalNote.trim() || undefined,
        reason: '人工阅卷',
      })
      // 后端会在「选了通过但总分不够」时把结果改成未通过，文案必须以返回值为准。
      const passed = updated?.result === 'PASSED'
      setReviewFeedback({
        tone: passed ? 'ok' : 'warn',
        text: passed ? '阅卷已提交，该考生考核通过。' : '阅卷已提交，该考生本次考核未通过。',
      })
      closeReview()
      await Promise.all([
        run(() => getMyExamSessions()),
        loadPending(),
      ])
    } catch (e) {
      setReviewActionError(e instanceof ApiError ? describeApiError(e.code, e.message) : '阅卷提交失败，请稍后重试。')
    } finally {
      setReviewSubmitting(false)
    }
  }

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
        {data?.items?.map((session) => <SessionRow key={session.sessionId} session={session} />)}
      </section>

      {reviewFeedback && (
        <div
          role="status"
          className={`panel-ink mb-4 px-4 py-3 text-sm ${reviewFeedback.tone === 'warn' ? 'text-cinnabar' : 'text-jade'}`}
        >
          {reviewFeedback.text}
        </div>
      )}

      {isReviewer && (
        <>
          {reviewTargetId && (
            <section className="panel-ink mb-4 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm text-ochre">人工阅卷</h2>
                  <p className="mt-1 text-xs text-text-muted">
                    {reviewDetail?.displayNameSnapshot ?? '考生'} · 试卷 {reviewTargetId.slice(0, 8)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeReview}
                  className="rounded-full bg-ink-700 px-3 py-1 text-xs text-text-secondary hover:text-text-primary"
                >
                  关闭
                </button>
              </div>

              {reviewLoading && <LoadingState />}
              {reviewError && <p className="mt-3 text-sm text-cinnabar">{reviewError}</p>}

              {reviewDetail && (
                <>
                  <div className="mt-3 flex flex-wrap gap-4 text-xs text-text-muted">
                    <span>客观题得分 <strong className="text-text-primary">{objectiveScore}</strong></span>
                    <span>简答题得分 <strong className="text-text-primary">{manualTotal}</strong></span>
                    <span>
                      合计 <strong className="text-text-primary">{totalScore}</strong>
                      {passScore != null ? ` / 及格 ${passScore}` : ''}
                    </span>
                  </div>

                  {!canReview && (
                    <p className="mt-3 rounded-sm bg-ink-700/60 px-3 py-2 text-xs text-text-secondary">
                      协助者可以查看试卷与评分标准；阅卷结果由 ADMIN 或 OWNER 提交。
                    </p>
                  )}

                  <div className="mt-4 space-y-4">
                    {questions.map((question, index) => {
                      const answer = answerMap.get(question.questionId)
                      const isShort = question.type === 'SHORT_TEXT'
                      return (
                        <div key={question.questionId} className="rounded-sm border border-ink/20 p-3">
                          <div className="flex items-start justify-between gap-3">
                            <p className="text-sm text-text-primary">
                              {index + 1}. {question.stem ?? '题干缺失'}
                            </p>
                            <span className="shrink-0 text-[11px] text-text-muted">
                              {QUESTION_TYPE_LABELS[question.type ?? ''] ?? question.type ?? '题目'} · {question.score ?? 0} 分
                            </span>
                          </div>

                          {isShort ? (
                            <>
                              <div className="mt-2 rounded-sm bg-ink-700/60 p-2">
                                <p className="text-[11px] text-text-muted">考生作答</p>
                                <p className="mt-1 whitespace-pre-wrap text-sm text-text-primary">{answerText(answer)}</p>
                              </div>
                              {question.referenceAnswer && (
                                <div className="mt-2 rounded-sm bg-ink-700/40 p-2">
                                  <p className="text-[11px] text-text-muted">参考答案</p>
                                  <p className="mt-1 whitespace-pre-wrap text-sm text-text-secondary">{question.referenceAnswer}</p>
                                </div>
                              )}
                              <label className="mt-2 flex items-center gap-2 text-xs text-text-muted">
                                得分
                                <input
                                  type="number"
                                  min={0}
                                  max={question.score ?? 0}
                                  step={1}
                                  value={scores[question.questionId] ?? ''}
                                  onChange={(event) => {
                                    setScores((current) => ({ ...current, [question.questionId]: event.target.value }))
                                    setReviewActionError('')
                                  }}
                                  disabled={!canReview}
                                  className="w-20 rounded-md border border-ink-600 bg-surface-dark px-2 py-1 text-sm text-text-primary outline-none focus:border-indigo disabled:opacity-50"
                                />
                                <span>/ {question.score ?? 0}</span>
                              </label>
                            </>
                          ) : (
                            <div className="mt-2 text-xs text-text-muted">
                              <p>考生选择：{answerText(answer)}</p>
                              {question.correctOptionIds?.length ? (
                                <p className="mt-1">
                                  正确答案：{question.correctOptionIds.map((id) => optionText(question, id)).join('、')}
                                  <span className={`ml-2 ${objectiveCorrect(question, answer) ? 'text-jade' : 'text-cinnabar'}`}>
                                    {objectiveCorrect(question, answer) ? '得分' : '未得分'}
                                  </span>
                                </p>
                              ) : null}
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>

                  {canReview && (
                    <div className="mt-4 border-t border-ink/20 pt-4">
                      <div className="flex flex-wrap items-center gap-4 text-sm">
                        <span className="text-xs text-text-muted">阅卷结果</span>
                        {(['PASSED', 'FAILED'] as const).map((value) => (
                          <label key={value} className="flex items-center gap-1 text-xs text-text-primary">
                            <input
                              type="radio"
                              name="review-result"
                              value={value}
                              checked={reviewResult === value}
                              onChange={() => setReviewResult(value)}
                            />
                            {value === 'PASSED' ? '通过' : '未通过'}
                          </label>
                        ))}
                        {reviewResult === 'PASSED' && passScore != null && totalScore < passScore && (
                          <span className="text-xs text-cinnabar">总分未达到及格线，提交后会记为未通过。</span>
                        )}
                      </div>

                      <label className="mt-3 block text-xs text-text-muted">
                        评语（考生可见）
                        <textarea
                          value={publicComment}
                          onChange={(event) => { setPublicComment(event.target.value); setReviewActionError('') }}
                          rows={3}
                          maxLength={1000}
                          className="mt-1 w-full rounded-md border border-ink-600 bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                        />
                      </label>

                      <label className="mt-2 block text-xs text-text-muted">
                        内部备注（仅管理员可见，可不填）
                        <textarea
                          value={internalNote}
                          onChange={(event) => setInternalNote(event.target.value)}
                          rows={2}
                          maxLength={1000}
                          className="mt-1 w-full rounded-md border border-ink-600 bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                        />
                      </label>

                      {reviewActionError && <p className="mt-2 text-xs text-cinnabar">{reviewActionError}</p>}

                      <button
                        type="button"
                        onClick={() => void submitReview()}
                        disabled={reviewSubmitting}
                        className="mt-3 rounded-full bg-ochre/12 px-5 py-1.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/20 disabled:opacity-50"
                      >
                        {reviewSubmitting ? '提交中…' : '提交阅卷'}
                      </button>
                    </div>
                  )}
                </>
              )}
            </section>
          )}

          <section>
            <h2 className="mb-2 font-display text-sm text-ochre">
              待批阅的新人试卷{pending?.items?.length ? `（${pending.items.length}）` : ''}
            </h2>
            {pendingLoading && <LoadingState />}
            {!pendingLoading && !pending?.items?.length && <EmptyState text="没有待批阅的试卷" />}
            {pending?.items?.map((session) => (
              <SessionRow
                key={session.sessionId}
                session={session}
                showCandidate
                onReview={canReview ? () => void openReview(session.sessionId) : undefined}
              />
            ))}
            {!canReview && pending?.items?.length ? (
              <p className="mt-2 text-xs text-text-muted">协助者可以查看待批阅队列；阅卷结果由 ADMIN 或 OWNER 提交。</p>
            ) : null}
          </section>
        </>
      )}
    </PageLayout>
  )
}
