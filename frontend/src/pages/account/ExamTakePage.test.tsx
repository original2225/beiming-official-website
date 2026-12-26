/**
 * 独立答题页 `/exam/take/:sessionId`（2026-12-16 接上入口）。
 *
 * 这一页从 2026-12-14 写好起就挂在路由上，但全仓没有任何 navigate 入口 —— 等于没做。
 * ExamPage 那边把开考 / 继续答题都改成跳到这里，考核台不再内嵌卷面。
 * 这里钉住：取卷渲染、作答、20 秒自动存、交卷带答案、交卷回考核台、出错可重试与返回。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

const paper = {
  sessionId: 's-live',
  paperDirection: 'GENERAL',
  timeLimitMinutes: 60,
  passScore: 60,
  expiresAt: new Date(Date.now() + 3600_000).toISOString(),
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

const getExamPaper = vi.fn(async (_sessionId: string) => paper)
const saveExamAnswers = vi.fn(async (_sessionId: string, _body: unknown) => ({}))
const submitExam = vi.fn(async (_sessionId: string, _body?: unknown) => ({}))
const pauseExam = vi.fn(async (_sessionId: string, _body?: unknown) => ({
  data: { ...paper, pausedAt: new Date().toISOString() },
}))
const resumeExam = vi.fn(async (_sessionId: string, _body?: unknown) => ({ data: paper }))

vi.mock('../../api/modules/account', () => ({
  getExamPaper: (sessionId: string) => getExamPaper(sessionId),
  saveExamAnswers: (sessionId: string, body: unknown) => saveExamAnswers(sessionId, body),
  submitExam: (sessionId: string, body?: unknown) => submitExam(sessionId, body),
  pauseExam: (sessionId: string, body?: unknown) => pauseExam(sessionId, body),
  resumeExam: (sessionId: string, body?: unknown) => resumeExam(sessionId, body),
}))

import { ExamTakePage } from './ExamTakePage'

function Landing() {
  const loc = useLocation()
  return <div data-testid="landing">{loc.pathname + loc.search}</div>
}

function renderTake() {
  return render(
    <MemoryRouter initialEntries={['/exam/take/s-live']}>
      <Routes>
        <Route path="/exam/take/:sessionId" element={<ExamTakePage />} />
        <Route path="/exam" element={<Landing />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('ExamTakePage 独立答题页', () => {
  beforeEach(() => {
    cleanup()
    getExamPaper.mockReset()
    saveExamAnswers.mockReset()
    submitExam.mockReset()
    getExamPaper.mockResolvedValue(paper)
    saveExamAnswers.mockResolvedValue({})
    submitExam.mockResolvedValue({})
  })

  it('按路由上的 sessionId 取卷并渲染第一题', async () => {
    renderTake()
    expect(await screen.findByText(/末影箱能否被活塞推动/)).toBeTruthy()
    expect(getExamPaper).toHaveBeenCalledWith('s-live')
    // 卷头写的是这张卷实际考的方向（通用），不是意向方向
    expect(screen.getByText('通用守则卷')).toBeTruthy()
  })

  it('单选作答后 20 秒自动把答案存到服务器', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    try {
      renderTake()
      expect(await screen.findByText(/末影箱能否被活塞推动/)).toBeTruthy()

      // 没作答不空转
      vi.advanceTimersByTime(20000)
      expect(saveExamAnswers).not.toHaveBeenCalled()

      fireEvent.click(screen.getByRole('button', { name: /不能/ }))
      await waitFor(() => expect(screen.getByText('1/2')).toBeTruthy())

      // 2026-12-26 花蝉报「客观题也不会及时保存，刷新页面会丢失」：
      // 原来只在 20 秒定时器里存，选完就刷新等于白答。现在改动后 600ms 防抖存一次。
      // 用 async 版推进：同步 advanceTimersByTime 只把定时器推到点，saveDraftNow 里
      // 的 await 微任务要等下一轮才跑完，waitFor 会先拿到空调用。
      await vi.advanceTimersByTimeAsync(600)
      await waitFor(() => expect(saveExamAnswers).toHaveBeenCalled())
      const [sid, body] = saveExamAnswers.mock.calls[0] as [string, Record<string, unknown>]
      expect(sid).toBe('s-live')
      expect(body.answers).toEqual(
        expect.arrayContaining([expect.objectContaining({ questionId: 'q-1', selectedOptionIds: ['o-2'] })]),
      )
    } finally {
      vi.useRealTimers()
    }
  })

  it('交卷前二次确认，确认后把答案一起递上去并回考核台', async () => {
    renderTake()
    await screen.findByText(/末影箱能否被活塞推动/)
    fireEvent.click(screen.getByRole('button', { name: /不能/ }))

    fireEvent.click(screen.getByRole('button', { name: /交卷/ }))
    // 确认弹窗列未答题数：第 2 题还没答
    expect(await screen.findByText(/还有 1 题没答/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '确认交卷' }))
    await waitFor(() => expect(submitExam).toHaveBeenCalled())
    const [sid, body] = submitExam.mock.calls[0] as [string, Record<string, unknown>]
    expect(sid).toBe('s-live')
    expect((body.answers as unknown[]).length).toBeGreaterThan(0)
    await waitFor(() => expect(screen.getByTestId('landing').textContent).toBe('/exam'))
  })

  it('取卷失败给重试与「返回考核台」', async () => {
    getExamPaper.mockRejectedValueOnce(new Error('boom'))
    renderTake()
    expect(await screen.findByText(/网络异常，请检查连接后重试/)).toBeTruthy()
    expect(screen.getByRole('button', { name: '返回考核台' })).toBeTruthy()
  })

  /**
   * 2026-12-26 花蝉：「没有回到考核台或者首页的方式」+「暂时退出答题台应该
   * 给予暂停考试时间」。这条钉住三件事：两个回退入口存在、暂时离开真的发 pause、
   * 暂停后页面明确说「已暂停」而不是继续跳秒。
   */
  it('提供考核台/首页入口，暂时离开会暂停计时并显示已暂停', async () => {
    renderTake()
    await screen.findByText(/末影箱能否被活塞推动/)

    expect(screen.getByRole('button', { name: '回考核台' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '回首页' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: /暂时离开/ }))
    await waitFor(() => expect(pauseExam).toHaveBeenCalled())
    expect(pauseExam.mock.calls[0][0]).toBe('s-live')

    // 遮罩与顶栏都要说「已暂停」，并且给「继续答题」的出口
    expect(await screen.findByText(/已暂停计时/)).toBeTruthy()
    // 顶栏与遮罩都给了「继续答题」，取第一个即可
    fireEvent.click(screen.getAllByRole('button', { name: /继续答题/ })[0])
    await waitFor(() => expect(resumeExam).toHaveBeenCalled())
    await waitFor(() => expect(screen.queryByText(/已暂停计时/)).toBeNull())
  })
})
