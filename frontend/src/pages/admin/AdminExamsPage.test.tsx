/**
 * 考核后台 —— 锁住三件事：
 * 1. 默认拉「待批阅」队列，按来源（即时考核）过滤；
 * 2. 加载失败必须显示错误 + 重试，不能伪装成「没有待批阅的卷子」；
 * 3. 判分、放行重考、剔除资格三个动作按权限出现：协助者能判分，不能放人、不能撤资格。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({
  list: vi.fn(),
  detail: vi.fn(),
  review: vi.fn(),
  retake: vi.fn(),
  revoke: vi.fn(),
  role: { value: 'ADMIN' as string },
}))

vi.mock('../../api/modules/account', () => ({
  getAdminExamSessions: (params: unknown) => h.list(params),
  getAdminExamSession: (id: string) => h.detail(id),
  manualReviewExam: (id: string, body: unknown) => h.review(id, body),
  allowExamRetake: (id: string, body: unknown) => h.retake(id, body),
  revokeExamQualification: (id: string, body: unknown) => h.revoke(id, body),
}))

vi.mock('../../hooks/usePermissions', () => ({
  usePermissions: () => {
    const rank: Record<string, number> = { USER: 0, HELPER: 1, ADMIN: 2, OWNER: 3 }
    return {
      user: { role: h.role.value },
      hasRole: (required: string) => rank[h.role.value] >= (rank[required] ?? 99),
      hasCapability: () => false,
      canAccessAdmin: rank[h.role.value] >= 1,
      canAccessOps: false,
    }
  },
}))

import { AdminExamsPage } from './AdminExamsPage'

const pendingSession = {
  sessionId: 'exam-3001',
  displayNameSnapshot: '新玩家阿野',
  reviewDirection: 'REDSTONE',
  attemptType: 'FIRST_TIME',
  origin: 'IMMEDIATE',
  status: 'PENDING_MANUAL_REVIEW',
  result: 'PENDING',
  submittedAt: '2026-12-05T01:20:00Z',
  createdAt: '2026-12-05T01:00:00Z',
  scoreSummary: { objectiveScore: 20, passScore: 40 },
}

const passedSession = {
  ...pendingSession,
  sessionId: 'exam-3002',
  status: 'MANUAL_PASSED',
  result: 'PASSED',
}

const failedSession = {
  ...pendingSession,
  sessionId: 'exam-3003',
  status: 'MANUAL_FAILED',
  result: 'FAILED',
  retakeAuthorized: false,
}

const detail = {
  ...pendingSession,
  paper: {
    questions: [
      { questionId: 'q-1', type: 'SINGLE_CHOICE', stem: '共享红石机前要先做什么？', score: 10, correctOptionIds: ['A'] },
      { questionId: 'q-2', type: 'SHORT_TEXT', stem: '说明如何保持复现。', score: 30, referenceAnswer: '记录时序并留回滚' },
    ],
  },
  answerSheet: {
    answers: [
      { questionId: 'q-1', selectedOptionIds: ['A'] },
      { questionId: 'q-2', textAnswer: '先记时序' },
    ],
  },
}

function renderPage(initialEntry = '/admin/exams') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <AdminExamsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.list.mockReset()
  h.detail.mockReset()
  h.review.mockReset()
  h.retake.mockReset()
  h.revoke.mockReset()
  h.role.value = 'ADMIN'
  h.list.mockResolvedValue({ items: [pendingSession], page: 1, pageSize: 20, total: 1 })
  h.detail.mockResolvedValue(detail)
})

describe('考核后台', () => {
  it('默认只拉即时考核的待批阅队列', async () => {
    renderPage()
    expect(await screen.findByText('新玩家阿野')).toBeTruthy()
    expect(h.list).toHaveBeenCalledWith(
      expect.objectContaining({
        origin: 'IMMEDIATE',
        status: 'PENDING_MANUAL_REVIEW,SUPPLEMENT_SUBMITTED',
        page: 1,
        pageSize: 20,
      }),
    )
  })

  it('队列为空时说「没有待批阅」，不是加载失败', async () => {
    h.list.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    renderPage()
    expect(await screen.findByText('没有待批阅的卷子')).toBeTruthy()
    expect(screen.queryByText(/请求失败/)).toBeNull()
  })

  it('加载失败显示错误和重试，不显示成空队列', async () => {
    const { ApiError } = await import('../../types/api')
    h.list.mockRejectedValue(new ApiError(500, 'exam internal error'))
    renderPage()
    // 页面上的具体措辞随错误码表变化，稳定判据是「有重试入口」且「没有落成空态」。
    expect(await screen.findByText('重试')).toBeTruthy()
    expect(screen.queryByText('没有待批阅的卷子')).toBeNull()
    expect(screen.queryByText('统一考试还没有场次')).toBeNull()
  })

  it('选中后能看到考生作答、标准答案与判分按钮', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('新玩家阿野'))
    expect(await screen.findByText(/共享红石机前要先做什么/)).toBeTruthy()
    expect(screen.getByText(/先记时序/)).toBeTruthy()
    expect(screen.getByText(/记录时序并留回滚/)).toBeTruthy()
    expect(screen.getByText('提交判分')).toBeTruthy()
  })

  it('判分要求每道问答题都打分、且处理说明必填', async () => {
    renderPage()
    fireEvent.click(await screen.findByText('新玩家阿野'))
    fireEvent.click(await screen.findByText('提交判分'))
    expect(await screen.findByText(/处理说明必填/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText(/处理说明/), { target: { value: '按答案批' } })
    fireEvent.click(screen.getByText('提交判分'))
    expect(await screen.findByText(/每道简答题/)).toBeTruthy()
    expect(h.review).not.toHaveBeenCalled()
  })

  it('通过判分时提交 manualScores + publicComment + reason', async () => {
    h.review.mockResolvedValue({ ...detail, status: 'MANUAL_PASSED', result: 'PASSED' })
    renderPage()
    fireEvent.click(await screen.findByText('新玩家阿野'))
    fireEvent.change(await screen.findByLabelText(/处理说明/), { target: { value: '答案完整' } })
    const scoreInput = screen.getByLabelText(/第 2 题得分/)
    fireEvent.change(scoreInput, { target: { value: '30' } })
    fireEvent.change(screen.getByLabelText(/评语/), { target: { value: '掌握得不错' } })
    fireEvent.click(screen.getByText('提交判分'))
    await waitFor(() => expect(h.review).toHaveBeenCalled())
    const body = h.review.mock.calls[0][1] as Record<string, unknown>
    expect(body.result).toBe('PASSED')
    expect(body.publicComment).toBe('掌握得不错')
    expect(body.reason).toBe('答案完整')
    expect(body.manualScores).toEqual([{ questionId: 'q-2', score: 30 }])
    expect(String(body.idempotencyKey).length).toBeGreaterThanOrEqual(8)
  })

  it('已通过的场次给「剔除考核资格」，协助者拿不到这个按钮的权限', async () => {
    h.list.mockResolvedValue({ items: [passedSession], page: 1, pageSize: 20, total: 1 })
    h.detail.mockResolvedValue({ ...detail, ...passedSession })
    h.role.value = 'HELPER'
    renderPage()
    fireEvent.click(await screen.findByText('新玩家阿野'))
    const revoke = await screen.findByText('剔除考核资格')
    expect((revoke as HTMLButtonElement).disabled).toBe(true)
    expect(h.revoke).not.toHaveBeenCalled()
  })

  it('未过且未放行的场次给「放行重考」', async () => {
    h.list.mockResolvedValue({ items: [failedSession], page: 1, pageSize: 20, total: 1 })
    h.detail.mockResolvedValue({ ...detail, ...failedSession })
    h.retake.mockResolvedValue({ ...detail, ...failedSession, retakeAuthorized: true })
    renderPage()
    fireEvent.click(await screen.findByText('新玩家阿野'))
    fireEvent.change(await screen.findByLabelText(/处理说明/), { target: { value: '给一次机会' } })
    fireEvent.click(screen.getByText('放行重考'))
    await waitFor(() => expect(h.retake).toHaveBeenCalled())
    expect(h.retake.mock.calls[0][1]).toMatchObject({ reason: '给一次机会' })
  })

  it('「统一考试」页签如实说没有发卷入口，不伪装成加载失败', async () => {
    h.list.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    renderPage()
    fireEvent.click(await screen.findByText('统一考试'))
    expect(await screen.findByText(/统一发卷的入口还没做/)).toBeTruthy()
    expect(h.list).toHaveBeenLastCalledWith(expect.objectContaining({ origin: 'UNIFIED' }))
  })

  it('从通知带 ?session= 进来时直接打开那一场', async () => {
    renderPage('/admin/exams?session=exam-3001')
    await waitFor(() => expect(h.detail).toHaveBeenCalledWith('exam-3001'))
    expect(await screen.findByText(/共享红石机前要先做什么/)).toBeTruthy()
  })
})
