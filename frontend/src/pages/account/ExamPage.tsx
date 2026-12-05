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
import { Link } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Pagination } from '../../components/data-display/Pagination'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { usePagination } from '../../hooks/usePagination'
import {
  createExamSession,
  getAdminExamSession,
  getAdminExamSessions,
  getCurrentExamSession,
  getCurrentWhitelistApplication,
  getExamPaper,
  getMyExamSessions,
  manualReviewExam,
  saveExamAnswers,
  submitExam, allowExamRetake, getOnboardingProgress } from '../../api/modules/account'
import { newIdempotencyKey } from '../../utils/idempotency'
import { ROUTES } from '../../constants/routes'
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

/**
 * 考生侧试卷（`GET /exams/me/sessions/{id}/paper`）。
 * 公开响应不会带 correctOptionIds / referenceAnswer，所以这里也不声明，
 * 避免有人顺手在答题界面里把答案渲染出来。
 */
interface ExamPaperQuestion {
  questionId: string
  type?: string
  stem?: string
  score?: number
  options?: { optionId: string; text?: string }[]
}

interface ExamPaperView {
  sessionId?: string
  paperId?: string
  timeLimitMinutes?: number
  passScore?: number
  questions?: ExamPaperQuestion[]
  /** 某些版本的响应把题目放在 items 里，读取时两种都认。 */
  items?: ExamPaperQuestion[]
  answers?: ExamAnswerView[]
  savedAnswers?: ExamAnswerView[]
}

/** 需要人工批改的两个状态：初次交卷待阅 / 补交后待阅。 */
const PENDING_STATUSES = ['PENDING_MANUAL_REVIEW', 'SUPPLEMENT_SUBMITTED'] as const

/**
 * 考生侧进度链（花蝉 2026-12-05）：一眼看清自己卡在哪一步。
 * 顺序就是考生真实要走的顺序，别按状态机内部枚举排列。
 */
const EXAM_STAGES = [
  { key: 'NO_APPLICATION', label: '还没申请', brief: '从这里开始', hint: '先在「入服申请」页提交申请，管理员初筛通过后才会发卷。' },
  { key: 'SUBMITTED', label: '已提交待初筛', brief: '约 1 个工作日', hint: '申请已在管理员手里，初筛通过后就能开始考核。' },
  { key: 'IN_EXAM', label: '卷子在手上', brief: '限时作答', hint: '答题中，交卷前都能改，记得先存草稿。' },
  { key: 'PENDING_REVIEW', label: '待阅卷', brief: '主观题人工复核', hint: '客观题已经判完，问答题在等管理员或协助者批阅。' },
  { key: 'BLOCKED', label: '没过等放行', brief: '看过意见再申请', hint: '这次没通过，要等管理员放行后才能重考。' },
  { key: 'PASSED', label: '已通过', brief: '等白名单交接', hint: '考核已通过，可以继续走白名单流程。' },
] as const

/** 进度链序号用汉字，避免阿拉伯数字在纸面上像页码（2026-12-06 重做考核台时定的）。 */
const STAGE_NUMERALS = ['一', '二', '三', '四', '五', '六'] as const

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

/** 成绩卡上的结果文案：判词只有「过 / 没过 / 待出分」三种，别把状态机内部枚举漏给考生。 */
function examResultLabel(result?: string): string {
  if (result === 'PASSED') return '已通过'
  if (result === 'FAILED') return '未通过'
  if (result === 'PENDING') return '待出分'
  return '—'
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

interface ExamPageProps {
  /**
   * 独立页模式（`/exam`，顶栏「考核台」进来的那一页）。
   *
   * 2026-12-06 花蝉提的：「考核台应该有独立的页面，不能复用个人信息页」。
   * 独立页不再渲染「注册记录」卡（账号 ID / 注册时间 / 当前身份属于个人档案），
   * 也不套 `AccountLayout`；`/me/exams` 仍走个人中心壳、保留那张卡。
   */
  standalone?: boolean
}

export function ExamPage({ standalone = false }: ExamPageProps = {}) {
  const user = useCurrentUser()
  const isReviewer = user?.role === 'OWNER' || user?.role === 'ADMIN' || user?.role === 'HELPER'
  // 后端 manual-review 放行 HELPER / ADMIN / OWNER（ExamApiContractTest 实测 helper-token 可通过），
  // 白名单通过/拒绝才只给 ADMIN 与 OWNER。
  const canReview = user?.role === 'OWNER' || user?.role === 'ADMIN' || user?.role === 'HELPER'

  const { page, pageSize, goTo } = usePagination()
  const { data, loading, error: listError, run } = useRequest<ExamSessionPage>()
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
  // 放行重考（花蝉 2026-12-04：没过的人要等人放行，自己开不出新卷）
  const canApproveRetake = user?.role === 'OWNER' || user?.role === 'ADMIN'
  const [retakeSubmitting, setRetakeSubmitting] = useState(false)
  const [retakeNote, setRetakeNote] = useState('')

  useEffect(() => { run(() => getMyExamSessions({ page, pageSize })) }, [run, page, pageSize])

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

  const approveRetake = async () => {
    if (!reviewTargetId) return
    setRetakeSubmitting(true)
    setRetakeNote('')
    try {
      const updated = await allowExamRetake(reviewTargetId, {
        idempotencyKey: `retake-${reviewTargetId}-${Date.now()}`,
        reason: '管理员放行重考',
      })
      setReviewDetail(updated)
      setRetakeNote('已放行，考生可以再开一次卷。')
    } catch (error) {
      setRetakeNote(error instanceof ApiError ? error.message : '放行失败，稍后再试。')
    } finally {
      setRetakeSubmitting(false)
    }
  }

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
    setRetakeNote('')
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
        run(() => getMyExamSessions({ page, pageSize })),
        loadPending(),
      ])
    } catch (e) {
      setReviewActionError(e instanceof ApiError ? describeApiError(e.code, e.message) : '阅卷提交失败，请稍后重试。')
    } finally {
      setReviewSubmitting(false)
    }
  }

  // ── 考生侧：进行中考试 / 开始考试 / 答题 ──
  const [currentSession, setCurrentSession] = useState<ExamSessionView | null>(null)
  const [currentChecked, setCurrentChecked] = useState(false)
  const [paper, setPaper] = useState<ExamPaperView | null>(null)
  const [answers, setAnswers] = useState<
    Record<string, { selectedOptionIds: string[]; textAnswer: string }>
  >({})
  const [examBusy, setExamBusy] = useState(false)
  const [starting, setStarting] = useState(false)
  const [submittingPaper, setSubmittingPaper] = useState(false)
  const [examError, setExamError] = useState('')
  const [examNotice, setExamNotice] = useState('')

  // 进度链要两份数据：当前入服申请 + 最近一场考核（花蝉 2026-12-05 要的六态）。
  const [application, setApplication] = useState<{ applicationId?: string; status?: string } | null>(null)
  const [applicationChecked, setApplicationChecked] = useState(false)
  const [recentSession, setRecentSession] = useState<ExamSessionView | null>(null)

  const refreshProgress = () => {
    getCurrentWhitelistApplication()
      .then((raw) => setApplication((raw as { applicationId?: string; status?: string } | null) ?? null))
      .catch(() => setApplication(null))
      .finally(() => setApplicationChecked(true))
    getMyExamSessions({ page: 1, pageSize: 1, sort: 'createdAt_desc' })
      .then((page) => setRecentSession(page.items?.[0] ?? null))
      .catch(() => setRecentSession(null))
  }

  const refreshCurrent = () => {
    // 没有进行中考试时后端返回 404/43900，这属于正常情况，不当错误展示。
    getCurrentExamSession()
      .then((raw) => setCurrentSession(raw ? (raw as ExamSessionView) : null))
      .catch(() => setCurrentSession(null))
      .finally(() => setCurrentChecked(true))
  }

  useEffect(() => {
    refreshCurrent()
    refreshProgress()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const paperQuestions = paper?.questions ?? paper?.items ?? []

  /**
   * 六态进度（花蝉 2026-12-05）：当前处在哪一步、在等谁。
   * 判据看「结果 + 有没有放行」，不看 status —— 状态机中间态太多，
   * 考生只关心两件事：我在等什么、现在能不能点。
   */
  const progress = (() => {
    if (currentSession) return { index: 2, note: EXAM_STAGES[2].hint }
    if (recentSession) {
      const status = recentSession.status ?? ''
      if (status === 'PENDING_MANUAL_REVIEW' || status === 'SUPPLEMENT_SUBMITTED') {
        return { index: 3, note: EXAM_STAGES[3].hint }
      }
      if (status === 'NEEDS_SUPPLEMENT') {
        return { index: 3, note: '管理员要求补充作答，回到这份卷子补交就行。' }
      }
      if (recentSession.result === 'PASSED') return { index: 5, note: EXAM_STAGES[5].hint }
      if (recentSession.result === 'FAILED') {
        return recentSession.retakeAuthorized
          ? { index: 4, note: '管理员已经放行，可以重新开始考试。' }
          : { index: 4, note: EXAM_STAGES[4].hint }
      }
    }
    if (application) {
      const approved = ['APPROVED', 'PASSED', 'WHITELISTED'].includes(application.status ?? '')
      return approved
        ? { index: 1, note: '初筛已通过，可以开始考试。' }
        : { index: 1, note: EXAM_STAGES[1].hint }
    }
    return { index: 0, note: EXAM_STAGES[0].hint }
  })()

  /** 没过且没放行：按钮直接禁用，别等人点了才吃 409/43916。 */
  const retakeBlocked =
    !currentSession && recentSession?.result === 'FAILED' && !recentSession.retakeAuthorized

  /**
   * 三卡里的「下一步」：只说这一步该怎么走，不编还没发生的事。
   * 步数来自上面同一份 progress，别在文案里另写一套判据。
   */
  const nextAction = (() => {
    if (currentSession) return '继续答题，交卷后自动判分'
    switch (progress.index) {
      case 0:
        return '提交「入服申请」'
      case 1:
        return '等管理员初筛'
      case 3:
        return '等阅卷结果'
      case 4:
        return recentSession?.retakeAuthorized ? '重新开始考试' : '在批阅意见里申请放行'
      case 5:
        return '继续走白名单流程'
      default:
        return '—'
    }
  })()

  /** 成绩环 = 得分占及格线的比例，缺及格线时退回「满分 100」的写法。 */
  const scoreTotal = recentSession?.scoreSummary?.totalScore
  const scoreBase = recentSession?.scoreSummary?.passScore ?? 100
  const scorePercent =
    scoreTotal != null && scoreBase > 0
      ? Math.min(100, Math.round((Number(scoreTotal) / Number(scoreBase)) * 100))
      : 0
  const answeredCount = paperQuestions.filter((question) => {
    const value = answers[question.questionId]
    if (!value) return false
    return question.type === 'SHORT_TEXT'
      ? value.textAnswer.trim().length > 0
      : value.selectedOptionIds.length > 0
  }).length

  const fillAnswers = (next: ExamPaperView) => {
    const initial: Record<string, { selectedOptionIds: string[]; textAnswer: string }> = {}
    for (const answer of next.answers ?? next.savedAnswers ?? []) {
      initial[answer.questionId] = {
        selectedOptionIds: answer.selectedOptionIds ?? [],
        textAnswer: answer.textAnswer ?? '',
      }
    }
    setAnswers(initial)
  }

  const openPaper = async (sessionId: string) => {
    setExamBusy(true)
    setExamError('')
    setExamNotice('')
    try {
      const next = (await getExamPaper(sessionId)) as ExamPaperView
      setPaper(next)
      fillAnswers(next)
    } catch (e) {
      setExamError(e instanceof ApiError ? describeApiError(e.code, e.message) : '试卷加载失败，请稍后重试。')
    } finally {
      setExamBusy(false)
    }
  }

  const startExam = async () => {
    setStarting(true)
    setExamError('')
    setExamNotice('')
    try {
      // 创建会话必须带 applicationId（onboarding 正式交接），否则后端 400/40001。
      const application = (await getCurrentWhitelistApplication()) as { applicationId?: string } | null
      if (!application?.applicationId) {
        setExamError('还没有入服申请记录。先在「入服申请」页提交申请，再回来开始考核。')
        return
      }
      // 两轮制：通用守则卷先考（所有人），过了才轮到方向卷。后端对显式传 stage 的请求强校验顺序，
      // 所以这里必须按 onboarding 的真实进度选轮次，不能一律按方向出卷。
      const onboarding = (await getOnboardingProgress()) as { steps?: Array<{ key?: string; status?: string }> } | null
      const generalDone = (onboarding?.steps ?? [])
        .some((step) => step.key === 'GENERAL_EXAM_PASSED' && step.status === 'COMPLETED')
      const created = (await createExamSession({
        applicationId: application.applicationId,
        stage: generalDone ? 'DIRECTION' : 'GENERAL',
        idempotencyKey: newIdempotencyKey(),
      })) as ExamSessionView
      setCurrentSession(created)
      await openPaper(created.sessionId)
    } catch (e) {
      setExamError(e instanceof ApiError ? describeApiError(e.code, e.message) : '创建考试失败，请稍后重试。')
    } finally {
      setStarting(false)
    }
  }

  const toggleOption = (questionId: string, optionId: string, multiple: boolean) => {
    setExamError('')
    setAnswers((current) => {
      const previous = current[questionId] ?? { selectedOptionIds: [], textAnswer: '' }
      const selected = previous.selectedOptionIds
      const nextIds = multiple
        ? selected.includes(optionId)
          ? selected.filter((id) => id !== optionId)
          : [...selected, optionId]
        : [optionId]
      return { ...current, [questionId]: { ...previous, selectedOptionIds: nextIds } }
    })
  }

  const answerPayload = () =>
    Object.entries(answers).map(([questionId, value]) => ({
      questionId,
      ...(value.textAnswer.trim() ? { textAnswer: value.textAnswer } : {}),
      ...(value.selectedOptionIds.length ? { selectedOptionIds: value.selectedOptionIds } : {}),
    }))

  const saveDraft = async () => {
    if (!currentSession) return
    setExamBusy(true)
    setExamError('')
    setExamNotice('')
    try {
      await saveExamAnswers(currentSession.sessionId, {
        answers: answerPayload(),
        idempotencyKey: newIdempotencyKey(),
      })
      setExamNotice('草稿已保存，可以关掉页面稍后继续。')
    } catch (e) {
      setExamError(e instanceof ApiError ? describeApiError(e.code, e.message) : '草稿保存失败，请稍后重试。')
    } finally {
      setExamBusy(false)
    }
  }

  const submitPaper = async () => {
    if (!currentSession) return
    const unanswered = paperQuestions.filter((question) => {
      const value = answers[question.questionId]
      if (!value) return true
      return question.type === 'SHORT_TEXT'
        ? value.textAnswer.trim().length === 0
        : value.selectedOptionIds.length === 0
    })
    const tip =
      unanswered.length > 0
        ? `还有 ${unanswered.length} 道题没作答，提交后不能再修改。确定提交吗？`
        : '提交后不能再修改，确定提交吗？'
    if (typeof window !== 'undefined' && !window.confirm(tip)) return

    setSubmittingPaper(true)
    setExamError('')
    setExamNotice('')
    try {
      await submitExam(currentSession.sessionId)
      setPaper(null)
      setCurrentSession(null)
      setExamNotice('试卷已提交。判分完成后，结果会出现在下面的考核记录里。')
      refreshCurrent()
      refreshProgress()
      void run(() => getMyExamSessions({ page, pageSize }))
    } catch (e) {
      setExamError(e instanceof ApiError ? describeApiError(e.code, e.message) : '提交失败，请稍后重试。')
    } finally {
      setSubmittingPaper(false)
    }
  }

  return (
    <PageLayout variant="account">
      <div className={standalone ? 'mx-auto w-full max-w-4xl' : undefined}>
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="考" />
          <h1 className="font-display text-2xl text-indigo">{standalone ? '考核台' : '考核'}</h1>
        </div>
        <InkStroke />
        <p className="mt-3 text-xs text-text-secondary">
          {standalone
            ? '入服考核的进度、答卷与批阅结果都在这里。'
            : '这里记录你的入服考核进度与批阅结果。'}
        </p>
      </div>

      {!standalone && (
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
      )}

      {/* 考核台重做（2026-12-06 花蝉：仿正式考试系统）：六段进程 + 三卡概览 + 参数条 */}
      <section className="panel-ink relative mb-3 overflow-hidden p-5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-1 -bottom-7 select-none font-display text-[104px] leading-none text-ink/[0.035]"
        >
          考
        </span>
        <div className="mb-4 flex items-baseline justify-between gap-3">
          <h2 className="font-display text-sm text-indigo">考核进度</h2>
          <span className="text-xs text-text-muted">
            已完成 {progress.index} / {EXAM_STAGES.length} · 当前：{EXAM_STAGES[progress.index].label}
          </span>
        </div>
        {!applicationChecked ? (
          <LoadingState text="正在读取考核进度…" />
        ) : (
          <>
            <ol className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
              {EXAM_STAGES.map((stage, index) => {
                const done = index < progress.index
                const current = index === progress.index
                return (
                  <li key={stage.key}>
                    <div className="h-1 overflow-hidden rounded-full bg-ink/10">
                      <div
                        className={`h-full rounded-full ${current ? 'bg-ochre' : done ? 'bg-jade/80' : ''}`}
                      />
                    </div>
                    <div className="mt-2 flex items-baseline gap-1.5">
                      <span
                        className={`shrink-0 font-display text-[11px] ${current ? 'text-ochre' : 'text-ink/40'}`}
                      >
                        {STAGE_NUMERALS[index]}
                      </span>
                      <span
                        className={`font-display text-[13px] ${
                          current
                            ? 'font-semibold text-text-primary'
                            : done
                              ? 'text-text-secondary'
                              : 'text-text-muted'
                        }`}
                      >
                        {stage.label}
                      </span>
                    </div>
                    <p className="mt-1 pl-[21px] text-[11px] text-text-muted">{stage.brief}</p>
                  </li>
                )
              })}
            </ol>
            <p className="mt-4 text-xs text-text-muted">{progress.note}</p>
          </>
        )}
      </section>

      <div className="mb-3 grid gap-3 lg:grid-cols-[1.25fr_1fr_1fr]">
        <section className="panel-ink flex flex-col p-4">
          <p className="font-display text-[11px] tracking-[0.18em] text-text-muted">当前阶段</p>
          <p className="mt-2 font-display text-xl text-text-primary">{EXAM_STAGES[progress.index].label}</p>
          <p className="mt-1 text-xs leading-relaxed text-text-secondary">
            {currentSession ? '卷子在手上，点下面的「继续答题」回去作答。' : '按下面的下一步操作即可推进。'}
          </p>
          <div className="mt-auto flex items-baseline justify-between gap-3 border-t border-ink/10 pt-3">
            <span className="text-[11px] tracking-[0.14em] text-text-muted">下一步</span>
            <span className="font-display text-xs text-indigo">{nextAction}</span>
          </div>
        </section>

        <section className="panel-ink flex flex-col p-4">
          <p className="font-display text-[11px] tracking-[0.18em] text-text-muted">成绩概览</p>
          {recentSession?.scoreSummary?.totalScore != null ? (
            <>
              <div className="mt-2 flex items-center gap-3">
                <div
                  className="grid h-16 w-16 shrink-0 place-items-center rounded-full"
                  style={{
                    background: `conic-gradient(var(--color-jade) ${scorePercent}%, rgba(26, 26, 26, 0.08) ${scorePercent}% 100%)`,
                  }}
                >
                  <span className="grid h-12 w-12 place-items-center rounded-full bg-surface font-display text-base text-text-primary">
                    {recentSession.scoreSummary.totalScore}
                  </span>
                </div>
                <div className="text-[11px] leading-relaxed text-text-muted">
                  <TimeDisplay iso={recentSession.createdAt} />
                  <br />
                  {recentSession.scoreSummary.passScore != null
                    ? `及格线 ${recentSession.scoreSummary.passScore} 分`
                    : examResultLabel(recentSession.result)}
                </div>
              </div>
              <p className="mt-auto pt-3 text-[11px] text-text-muted">
                环为「得分 / 及格线」
                {data?.total ? ` · 共 ${data.total} 场` : ''}
              </p>
            </>
          ) : (
            // 没成绩不等于没内容：主数字用「考了几次」，下面两行补最近结果与及格线，
            // 这样三卡等高时中间这一格有主数据、不至于轻成一张小表。
            <div className="mt-3 flex flex-1 flex-col">
              <div className="flex items-baseline gap-2">
                <span className="font-display text-2xl text-text-primary">{data?.total ?? 0}</span>
                <span className="text-xs text-text-muted">次考核</span>
              </div>
              <div className="mt-auto space-y-2 border-t border-ink/10 pt-2.5">
                {[
                  ['最近结果', recentSession ? examResultLabel(recentSession.result) : '未参加'],
                  ['及格线', paper?.passScore != null ? `${paper.passScore} 分` : '见卷面'],
                ].map(([label, value]) => (
                  <div key={label} className="flex items-baseline justify-between gap-3 text-xs">
                    <span className="text-text-muted">{label}</span>
                    <span className="font-display text-text-primary">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="panel-ink flex flex-col p-4">
          <p className="font-display text-[11px] tracking-[0.18em] text-text-muted">重考</p>
          <p className="mt-2 font-display text-base text-text-primary">
            {retakeBlocked
              ? '需管理员放行'
              : recentSession?.result === 'FAILED' && recentSession.retakeAuthorized
                ? '已放行，可重考'
                : '不限制'}
          </p>
          <p className="mt-auto pt-3 text-[11px] leading-relaxed text-text-muted">
            没通过要等管理员放行才能再考；放行后回到本页即可重新发卷。
          </p>
        </section>
      </div>

      <div className="panel-ink mb-3 grid grid-cols-2 divide-x divide-ink/10 sm:grid-cols-4">
        {[
          ['考试科目', '入服考核'],
          [
            '时长 · 题量',
            paper
              ? `${paper.timeLimitMinutes ? `${paper.timeLimitMinutes} 分钟` : '不限时'} · ${paperQuestions.length} 题`
              : '发卷后显示',
          ],
          ['及格线', paper?.passScore != null ? `${paper.passScore} 分` : '见卷面'],
          ['可考次数', '不限 · 需放行'],
        ].map(([label, value]) => (
          <div key={label} className="px-4 py-3">
            <span className="block font-display text-[10.5px] tracking-[0.14em] text-text-muted">
              {label}
            </span>
            <b className="mt-1.5 block font-display text-[13.5px] font-semibold text-text-primary">
              {value}
            </b>
          </div>
        ))}
      </div>

      {/* 行动卡：深墨底承托「现在能不能点」，与纸面卡拉开层级 */}
      <section className="mb-4 overflow-hidden rounded-lg bg-indigo px-6 py-5 text-rice-50">
        {!currentChecked && <p className="text-xs text-rice-50/70">正在检查是否有进行中的考试…</p>}

        {currentChecked && !currentSession && !paper && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] tracking-[0.18em] text-rice-50/60">进行中的考核</p>
              <p className="mt-1.5 font-display text-lg">当前没有进行中的考试</p>
              <p className="mt-1 text-xs leading-relaxed text-rice-50/75">
                {retakeBlocked
                  ? '上一次考核没通过，要等管理员放行后才能重考 —— 现在点也不会发卷。'
                  : '初筛通过后即可发卷；交卷先自动判分，需要人工复核的题目由管理员或协助者批阅。'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void startExam()}
              disabled={starting || retakeBlocked}
              title={retakeBlocked ? '这次没通过，要等管理员放行才能重考' : undefined}
              className="shrink-0 rounded-md bg-rice-50 px-5 py-2 font-display text-sm text-indigo transition-opacity hover:opacity-90 disabled:opacity-40"
            >
              {starting ? '正在创建…' : '开始考试'}
            </button>
          </div>
        )}

        {currentSession && !paper && (
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] tracking-[0.18em] text-rice-50/60">进行中的考核</p>
              <p className="mt-1.5 font-display text-lg">
                {currentSession.title ?? currentSession.direction ?? '入服考核'}
              </p>
              <p className="mt-1 text-xs text-rice-50/75">
                开始于 <TimeDisplay iso={currentSession.createdAt} />
                {currentSession.expiresAt ? <> · 截止 <TimeDisplay iso={currentSession.expiresAt} /></> : null}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <StatusPill status={currentSession.status} />
              <button
                type="button"
                onClick={() => void openPaper(currentSession.sessionId)}
                className="rounded-md bg-rice-50 px-5 py-2 font-display text-sm text-indigo transition-opacity hover:opacity-90"
              >
                继续答题
              </button>
            </div>
          </div>
        )}

        {examError && <p className="mt-3 text-xs text-cinnabar">{examError}</p>}
        {examNotice && (
          <p role="status" className="mt-3 rounded-md bg-rice-50/15 px-3 py-2 text-xs text-rice-50">
            {examNotice}
          </p>
        )}

        {paper && currentSession && (
          <div className="panel-ink mt-3 p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-sm text-ochre">
                  答题 · {currentSession.title ?? currentSession.direction ?? '入服考核'}
                </h3>
                <p className="mt-1 text-xs text-text-muted">
                  {paper.timeLimitMinutes ? `限时 ${paper.timeLimitMinutes} 分钟` : '不限时'}
                  {paper.passScore != null ? ` · 及格 ${paper.passScore} 分` : ''}
                  {' · '}共 {paperQuestions.length} 题
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPaper(null)}
                className="text-xs text-text-secondary underline hover:text-text-primary"
              >
                收起
              </button>
            </div>

            {examBusy && <LoadingState />}

            {!examBusy && paperQuestions.length === 0 && (
              <EmptyState
                title="这份试卷还没有题目"
                text="模板可能还没发布题目，请联系管理员确认后再开始考试。"
              />
            )}

            <div className="mt-3 space-y-4">
              {paperQuestions.map((question, index) => {
                const value = answers[question.questionId] ?? { selectedOptionIds: [], textAnswer: '' }
                const isShort = question.type === 'SHORT_TEXT'
                const multiple = question.type === 'MULTIPLE_CHOICE'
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
                      <textarea
                        value={value.textAnswer}
                        onChange={(event) => {
                          const textAnswer = event.target.value
                          setAnswers((current) => ({
                            ...current,
                            [question.questionId]: { ...value, textAnswer },
                          }))
                          setExamError('')
                        }}
                        rows={4}
                        maxLength={2000}
                        aria-label={`第 ${index + 1} 题作答`}
                        placeholder="写下你的答案（可保存草稿，交卷前都能改）"
                        className="mt-2 w-full rounded-md border border-ink-600 bg-surface-dark px-3 py-2 text-sm text-text-primary outline-none focus:border-indigo"
                      />
                    ) : (
                      <div className="mt-2 space-y-1">
                        {(question.options ?? []).map((option) => (
                          <label
                            key={option.optionId}
                            className="flex items-start gap-2 text-sm text-text-secondary"
                          >
                            <input
                              type={multiple ? 'checkbox' : 'radio'}
                              name={`exam-${question.questionId}`}
                              checked={value.selectedOptionIds.includes(option.optionId)}
                              onChange={() => toggleOption(question.questionId, option.optionId, multiple)}
                              className="mt-1"
                            />
                            <span>{option.text ?? option.optionId}</span>
                          </label>
                        ))}
                        {(question.options ?? []).length === 0 && (
                          <p className="text-xs text-text-muted">这道题还没有选项，请联系管理员。</p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-ink/20 pt-3">
              <button
                type="button"
                onClick={() => void saveDraft()}
                disabled={examBusy || submittingPaper}
                className="rounded-full bg-ink-700 px-4 py-1.5 text-xs text-text-secondary transition-colors hover:text-text-primary disabled:opacity-50"
              >
                保存草稿
              </button>
              <button
                type="button"
                onClick={() => void submitPaper()}
                disabled={examBusy || submittingPaper}
                className="rounded-full bg-ochre/12 px-4 py-1.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/20 disabled:opacity-50"
              >
                {submittingPaper ? '提交中…' : '提交试卷'}
              </button>
              <span className="text-xs text-text-muted">
                已答 {answeredCount} / {paperQuestions.length} 题。交卷后不能再修改，未批阅的简答题会进入人工阅卷。
              </span>
            </div>
          </div>
        )}
      </section>

      <div className="grid gap-3 lg:grid-cols-[1fr_340px]">
        <section className="panel-ink p-5">
          <h2 className="font-display text-sm text-indigo">考试须知</h2>
          <ol className="mt-3 space-y-2.5">
            {[
              ['一', '时长与题量以卷面为准，自发卷起计时；中途离开、断线都不暂停。'],
              ['二', '在线作答，一次交卷，交卷后不能修改；没作答的题按 0 分计。'],
              ['三', '客观题自动判分，主观题由管理员或协助者复核后出结果。'],
              ['四', '未通过可看批阅意见；重考要等管理员放行，放行后即可再考。'],
            ].map(([no, text]) => (
              <li key={no} className="flex gap-3 text-xs leading-7 text-text-secondary">
                <span className="shrink-0 font-display text-ochre">{no}</span>
                <span>{text}</span>
              </li>
            ))}
          </ol>
          <p className="mt-3 rounded-md bg-cinnabar/[0.07] px-3 py-2 text-[11px] leading-relaxed text-cinnabar">
            作弊、代考、泄露题目的，本次成绩作废，并按服规处理。
          </p>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-ink/10 pt-3">
            <span className="text-[11px] text-text-muted">还没提交入服申请？</span>
            <Link
              to={ROUTES.ONBOARDING}
              className="font-display text-xs text-indigo underline-offset-2 hover:underline"
            >
              去填「入服申请」→
            </Link>
          </div>
        </section>

        <section className="panel-ink p-4">
          <h2 className="mb-3 flex items-baseline justify-between gap-2 font-display text-sm text-indigo">
            我的考核记录
            {data?.total ? <em className="font-sans text-[11px] not-italic text-text-muted">共 {data.total} 场</em> : null}
          </h2>
        {loading && <LoadingState />}

        {!loading && listError && (
          <ErrorState
            message={
              listError.code === 41000 || listError.code === 41001 || listError.code === 41002
                ? '登录状态已失效，请重新登录后再看考核记录。'
                : listError.code < 0
                  ? '网络异常，请检查连接后重试'
                  : describeApiError(listError.code, listError.message)
            }
            onRetry={
              listError.code === 41000 || listError.code === 41001 || listError.code === 41002
                ? undefined
                : () => run(() => getMyExamSessions({ page, pageSize }))
            }
          />
        )}

        {!loading && !listError && !data?.items?.length && (
          <EmptyState
            title="还没有考核记录"
            text="开始一场考核并交卷后，这里会显示判分结果与批阅意见。"
            action={
              <Link to={ROUTES.MY_EXAMS} className="text-xs text-ochre underline-offset-2 hover:underline">
                回到页面顶部开始考试
              </Link>
            }
          />
        )}

        {!loading && !listError && data?.items?.map((session) => (
          <SessionRow key={session.sessionId} session={session} />
        ))}

        {!loading && !listError && data && data.total > pageSize && (
          <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />
        )}
        </section>
      </div>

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

                  {canApproveRetake && reviewDetail?.result === 'FAILED' && (
                    <div className="mt-4 border-t border-ink/20 pt-4">
                      <p className="text-xs text-text-muted">重考放行</p>
                      <p className="mt-1 text-xs text-text-secondary">
                        {reviewDetail.retakeAuthorized
                          ? '已放行。考生可以再开一次卷，交卷后会回到待批阅队列。'
                          : '这份卷子没过。按现在的规矩，考生自己开不出新卷，得先放行。'}
                      </p>
                      {!reviewDetail.retakeAuthorized && (
                        <button
                          type="button"
                          onClick={() => void approveRetake()}
                          disabled={retakeSubmitting}
                          className="mt-2 rounded-full bg-ochre/12 px-5 py-1.5 text-xs font-medium text-ochre transition-colors hover:bg-ochre/20 disabled:opacity-50"
                        >
                          {retakeSubmitting ? '放行中…' : '放行重考'}
                        </button>
                      )}
                      {retakeNote && <p className="mt-2 text-xs text-text-secondary">{retakeNote}</p>}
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
      </div>
    </PageLayout>
  )
}
