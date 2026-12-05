/**
 * 考核页双视图（2026-12-02 花蝉定）：
 *   - 普通玩家只看自己的考核记录，**不应**去调阅卷人接口
 *   - 阅卷人（OWNER / ADMIN / HELPER）必须多出「待批阅的新人试卷」一段
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mySessions = {
  items: [{ sessionId: 's-1', title: '生存服考核', status: 'AUTO_PASSED', createdAt: '2026-12-01T10:00:00Z' }],
  page: 1,
  pageSize: 20,
  total: 1,
}

const pendingSessions = {
  items: [{ sessionId: 's-2', displayNameSnapshot: '新人甲', status: 'PENDING_MANUAL_REVIEW', createdAt: '2026-12-02T09:00:00Z' }],
  page: 1,
  pageSize: 20,
  total: 1,
}

const getMyExamSessions = vi.fn(
  async (_params?: Record<string, unknown>): Promise<Record<string, unknown>> => mySessions,
)
const getAdminExamSessions = vi.fn(async (params?: Record<string, unknown>) => {
  // 2026-12-03：组件改成一次请求带逗号分隔的多个状态（PENDING_MANUAL_REVIEW,SUPPLEMENT_SUBMITTED），
  // 这里按集合判断，别再全等 —— 否则一条都匹配不上，待阅卷队列永远是空的。
  const statuses = String(params?.status ?? '').split(',')
  return statuses.includes('PENDING_MANUAL_REVIEW') ? pendingSessions : { ...pendingSessions, items: [] }
})

const currentSession = {
  sessionId: 's-live',
  title: '生存服考核',
  status: 'IN_PROGRESS',
  createdAt: '2026-12-04T01:00:00Z',
  expiresAt: '2026-12-04T02:00:00Z',
}

const paper = {
  sessionId: 's-live',
  timeLimitMinutes: 60,
  passScore: 60,
  questions: [
    {
      questionId: 'q-1',
      type: 'SINGLE_CHOICE',
      stem: '末影箱能否被活塞推动？',
      score: 5,
      options: [
        { optionId: 'o-1', text: '能' },
        { optionId: 'o-2', text: '不能' },
      ],
    },
    { questionId: 'q-2', type: 'SHORT_TEXT', stem: '简述红石中继器的作用。', score: 10 },
  ],
}

const getCurrentExamSession = vi.fn(async () => null as unknown)
const getExamPaper = vi.fn(async (_sessionId: string) => paper)
const saveExamAnswers = vi.fn(async (_sessionId: string, _body: unknown) => ({}))
const submitExam = vi.fn(async (_sessionId: string) => ({}))
const createExamSession = vi.fn(async (_body: unknown) => currentSession)
const getCurrentWhitelistApplication = vi.fn(async (): Promise<{ applicationId: string } | null> => ({ applicationId: 'app-1' }))

vi.mock('../../api/modules/account', () => ({
  getMyExamSessions: (params?: Record<string, unknown>) => getMyExamSessions(params),
  getAdminExamSessions: (params?: Record<string, unknown>) => getAdminExamSessions(params),
  getCurrentExamSession: () => getCurrentExamSession(),
  getExamPaper: (sessionId: string) => getExamPaper(sessionId),
  saveExamAnswers: (sessionId: string, body: unknown) => saveExamAnswers(sessionId, body),
  submitExam: (sessionId: string) => submitExam(sessionId),
  createExamSession: (body: unknown) => createExamSession(body),
  getCurrentWhitelistApplication: () => getCurrentWhitelistApplication(),
}))

let currentRole: 'USER' | 'HELPER' = 'USER'
vi.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    userId: 'usr_1',
    publicId: '丙午-0001',
    role: currentRole,
    username: 'tester',
    createdAt: '2026-11-24T10:00:00Z',
  }),
}))

import { ExamPage } from './ExamPage'

describe('ExamPage 双视图', () => {
  beforeEach(() => {
    cleanup()
    getMyExamSessions.mockClear()
    getAdminExamSessions.mockClear()
    getCurrentExamSession.mockClear()
    getExamPaper.mockClear()
    saveExamAnswers.mockClear()
    submitExam.mockClear()
    createExamSession.mockClear()
    getCurrentExamSession.mockResolvedValue(null)
    getCurrentWhitelistApplication.mockResolvedValue({ applicationId: 'app-1' })
    getMyExamSessions.mockResolvedValue(mySessions)
  })

  it('普通玩家不请求阅卷人接口，也看不到待批阅段', async () => {
    currentRole = 'USER'
    render(<MemoryRouter><ExamPage /></MemoryRouter>)
    expect(await screen.findByText('生存服考核')).toBeTruthy()
    expect(screen.getByText('我的考核记录')).toBeTruthy()
    expect(screen.queryByText(/待批阅的新人试卷/)).toBeNull()
    expect(getAdminExamSessions).not.toHaveBeenCalled()
  })

  it('没有考核记录时，成绩卡给三行统计，不留一块空白', async () => {
    currentRole = 'USER'
    getMyExamSessions.mockResolvedValue({ items: [], page: 1, pageSize: 10, total: 0 })
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    expect(await screen.findByText('成绩概览')).toBeTruthy()
    expect(screen.getByText('已考次数')).toBeTruthy()
    expect(screen.getByText('0 次')).toBeTruthy()
    expect(screen.getByText('未参加')).toBeTruthy()
  })

  it('阅卷人多出待批阅段，并带出考生名字', async () => {
    currentRole = 'HELPER'
    render(<MemoryRouter><ExamPage /></MemoryRouter>)
    expect(await screen.findByText(/待批阅的新人试卷/)).toBeTruthy()
    expect(await screen.findByText(/新人甲/)).toBeTruthy()
    expect(getAdminExamSessions).toHaveBeenCalled()
  })

  it('注册记录里显示对外账号 ID，不是内部 usr_ 主键', async () => {
    currentRole = 'USER'
    render(<MemoryRouter><ExamPage /></MemoryRouter>)
    expect(await screen.findByText('丙午-0001')).toBeTruthy()
  })

  it('独立页模式（/exam）：标题是考核台，不出现个人信息页的注册记录', async () => {
    currentRole = 'USER'
    getCurrentWhitelistApplication.mockResolvedValue(null)
    render(<MemoryRouter><ExamPage standalone /></MemoryRouter>)

    expect(await screen.findByRole('heading', { name: '考核台' })).toBeTruthy()
    expect(screen.queryByText('注册记录')).toBeNull()
    expect(screen.queryByText('丙午-0001')).toBeNull()
    // 考核本体还在：进度链与开始入口不能因为独立页被砍掉
    expect(await screen.findByText('考核进度')).toBeTruthy()
    expect(screen.getByRole('button', { name: '开始考试' })).toBeTruthy()
  })

  it('没有进行中的考试时给出开始入口，缺申请就明说而不是报 400', async () => {
    currentRole = 'USER'
    // 进度链和「开始考试」都会各查一次申请，所以不能只 once —— 后续会被默认值填回来。
    getCurrentWhitelistApplication.mockResolvedValue(null)
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    expect(await screen.findByText(/当前没有进行中的考试/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '开始考试' }))
    expect(await screen.findByText(/还没有入服申请记录/)).toBeTruthy()
    expect(createExamSession).not.toHaveBeenCalled()
  })

  it('有进行中的考试时继续答题，选完选项提交会调 submitExam', async () => {
    currentRole = 'USER'
    getCurrentExamSession.mockResolvedValueOnce(currentSession)
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true)
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    fireEvent.click(await screen.findByRole('button', { name: '继续答题' }))
    expect(await screen.findByText(/末影箱能否被活塞推动/)).toBeTruthy()
    expect(screen.getByText(/限时 60 分钟/)).toBeTruthy()

    const radios = screen.getAllByRole('radio')
    fireEvent.click(radios[1])
    expect(screen.getByText(/已答 1 \/ 2 题/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '提交试卷' }))
    await waitFor(() => expect(submitExam).toHaveBeenCalledWith('s-live'))
    expect(confirmSpy).toHaveBeenCalled()
    confirmSpy.mockRestore()
  })

  it('保存草稿会把已选答案交给后端', async () => {
    currentRole = 'USER'
    getCurrentExamSession.mockResolvedValueOnce(currentSession)
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    fireEvent.click(await screen.findByRole('button', { name: '继续答题' }))
    await screen.findByText(/末影箱能否被活塞推动/)
    fireEvent.click(screen.getAllByRole('radio')[0])
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))

    await waitFor(() =>
      expect(saveExamAnswers).toHaveBeenCalledWith(
        's-live',
        expect.objectContaining({
          answers: [expect.objectContaining({ questionId: 'q-1', selectedOptionIds: ['o-1'] })],
          idempotencyKey: expect.any(String),
        }),
      ),
    )
    expect(await screen.findByText(/草稿已保存/)).toBeTruthy()
  })

  it('记录加载失败时显示网络错误并可重试', async () => {
    currentRole = 'USER'
    getMyExamSessions.mockRejectedValueOnce(new Error('boom'))
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    expect(await screen.findByText(/网络异常，请检查连接后重试/)).toBeTruthy()
    getMyExamSessions.mockResolvedValueOnce(mySessions)
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('生存服考核')).toBeTruthy()
  })

  // ── 六态进度链（花蝉 2026-12-05）：考生要一眼看到卡在哪，别点完才吃 409 ──

  it('没过且没放行：停在第 5 步，开始考试禁用并写清原因', async () => {
    currentRole = 'USER'
    getMyExamSessions.mockResolvedValue({
      items: [
        {
          sessionId: 's-old',
          status: 'MANUAL_FAILED',
          result: 'FAILED',
          retakeAuthorized: false,
          createdAt: '2026-12-03T10:00:00Z',
        },
      ],
      page: 1,
      pageSize: 1,
      total: 1,
    })
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    // 阶段名在「进度链」和「当前阶段卡」各出现一次，这里只要求至少命中一处。
    expect((await screen.findAllByText('没过等放行')).length).toBeGreaterThan(0)
    const start = screen.getByRole('button', { name: '开始考试' })
    await waitFor(() => expect((start as HTMLButtonElement).disabled).toBe(true))
    expect(screen.getAllByText(/要等管理员放行后才能重考/).length).toBeGreaterThan(0)
    expect(createExamSession).not.toHaveBeenCalled()
  })

  it('已经放行：同样这一场，按钮恢复可点', async () => {
    currentRole = 'USER'
    getMyExamSessions.mockResolvedValue({
      items: [
        {
          sessionId: 's-old',
          status: 'MANUAL_FAILED',
          result: 'FAILED',
          retakeAuthorized: true,
          createdAt: '2026-12-03T10:00:00Z',
        },
      ],
      page: 1,
      pageSize: 1,
      total: 1,
    })
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    expect(await screen.findByText(/管理员已经放行，可以重新开始考试/)).toBeTruthy()
    const start = screen.getByRole('button', { name: '开始考试' })
    expect((start as HTMLButtonElement).disabled).toBe(false)
  })

  it('待阅卷：进度停在「待阅卷」并说明客观题已判完', async () => {
    currentRole = 'USER'
    getMyExamSessions.mockResolvedValue({
      items: [
        {
          sessionId: 's-review',
          status: 'PENDING_MANUAL_REVIEW',
          result: 'PENDING',
          createdAt: '2026-12-04T10:00:00Z',
        },
      ],
      page: 1,
      pageSize: 1,
      total: 1,
    })
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    expect(await screen.findByText(/问答题在等管理员或协助者批阅/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '开始考试' })).toBeTruthy()
  })

  it('还没申请：进度从第 1 步开始，并指路去入服申请', async () => {
    currentRole = 'USER'
    getCurrentWhitelistApplication.mockResolvedValue(null)
    getMyExamSessions.mockResolvedValue({ items: [], page: 1, pageSize: 1, total: 0 })
    render(<MemoryRouter><ExamPage /></MemoryRouter>)

    expect(await screen.findByText(/先在「入服申请」页提交申请/)).toBeTruthy()
  })
})
