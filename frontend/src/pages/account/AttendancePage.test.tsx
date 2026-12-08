/**
 * 游玩记录页测试：
 *   - 成功渲染：在线状态、累计游玩时长、场次、最近一次、按天分组的单条记录
 *   - 空态：没有记录不是错误，显示「还没有游玩记录。」而不是红字
 *   - 错误态：读取失败显示错误文本，不残留加载态
 *   - 加载更多：total 大于已加载条数时按钮出现，点下去按 page 请求并去重追加
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { PlaySession, PlaySessionsView } from '../../api/modules/account'

/** 今天的本地时刻 → ISO。页面按本地时区格式化，这样「今天」分组和 10:00 时钟都稳定。 */
function todayAt(hours: number, minutes: number): string {
  const date = new Date()
  date.setHours(hours, minutes, 0, 0)
  return date.toISOString()
}

function makeSessions(count: number, serverName: string): PlaySession[] {
  return Array.from({ length: count }, (_, index) => ({
    sessionId: `${serverName}-${index}`,
    serverName,
    playerName: 'Steve',
    joinedAt: todayAt(10, 0),
    leftAt: todayAt(11, 0),
    durationSeconds: 3600,
  }))
}

const sessionFixture: PlaySession = {
  sessionId: 's-1',
  serverName: '北冥 · 生电服',
  playerName: 'Steve',
  joinedAt: todayAt(10, 0),
  leftAt: todayAt(13, 12),
  durationSeconds: 11520, // 3 小时 12 分
}

const viewFixture: PlaySessionsView = {
  summary: {
    totalSeconds: 11520,
    sessionCount: 1,
    playingNow: null,
    lastPlayedAt: todayAt(10, 0),
  },
  sessions: [sessionFixture],
  page: 1,
  pageSize: 20,
  total: 1,
}

const pageTwoSession: PlaySession = {
  sessionId: 's-21',
  serverName: '北冥 · 模组服',
  playerName: 'Steve',
  joinedAt: todayAt(9, 30),
  leftAt: todayAt(10, 0),
  durationSeconds: 1800,
}

const getMyPlaySessions = vi.fn<(page?: number, pageSize?: number) => Promise<PlaySessionsView>>()

vi.mock('../../api/modules/account', () => ({
  getMyPlaySessions: (page?: number, pageSize?: number) => getMyPlaySessions(page, pageSize),
}))

import { AttendancePage } from './AttendancePage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AttendancePage />
    </MemoryRouter>,
  )
}

describe('AttendancePage 游玩记录', () => {
  beforeEach(() => {
    cleanup()
    getMyPlaySessions.mockClear()
    getMyPlaySessions.mockResolvedValue(viewFixture)
  })

  it('成功渲染：在线状态、累计时长、按天分组的记录', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('北冥 · 生电服')).toBeInTheDocument())

    expect(getMyPlaySessions).toHaveBeenCalledWith(1, 20)

    const body = document.body.textContent ?? ''
    expect(body).toContain('当前不在线')
    expect(body).toContain('累计游玩')
    expect(body).toContain('3 小时 12 分') // summary.totalSeconds
    expect(body).toContain('场次')
    expect(body).toContain('最近一次')
    expect(body).toContain('今天') // 分组标题
    expect(body).toContain('10:00 → 13:12 · Steve')
    expect(body).toContain('共 3 小时 12 分') // 分组小计
    // total === sessions.length，不该出现「加载更多」
    expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull()
  })

  it('空态：没有记录时给玩法引导，不当成错误', async () => {
    getMyPlaySessions.mockResolvedValue({
      summary: { totalSeconds: 0, sessionCount: 0, playingNow: null, lastPlayedAt: null },
      sessions: [],
      page: 1,
      pageSize: 20,
      total: 0,
    })
    renderPage()
    await waitFor(() => expect(screen.getByText('还没有游玩记录。')).toBeInTheDocument())

    const body = document.body.textContent ?? ''
    expect(body).toContain('进服玩一次，下线后这里就会出现那条记录。')
    expect(body).toContain('最近一次')
    expect(body).toContain('—') // lastPlayedAt 为空
  })

  it('错误态：读取失败显示 message，加载态收干净', async () => {
    getMyPlaySessions.mockRejectedValue(new Error('游玩记录读不到'))
    renderPage()
    await waitFor(() => expect(screen.getByText('游玩记录读不到')).toBeInTheDocument())

    expect(screen.queryByText('加载中...')).toBeNull()
    expect(screen.queryByText('还没有游玩记录。')).toBeNull()
  })

  it('加载更多：按第二页请求并去重追加', async () => {
    const firstPage = makeSessions(20, '北冥 · 生电服')
    getMyPlaySessions.mockImplementation(async (page?: number) =>
      page === 2
        ? { ...viewFixture, sessions: [pageTwoSession], page: 2, total: 21 }
        : { ...viewFixture, sessions: firstPage, total: 21, summary: { ...viewFixture.summary, sessionCount: 21 } },
    )
    renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: '加载更多' })).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '加载更多' }))
    await waitFor(() => expect(screen.getByText('北冥 · 模组服')).toBeInTheDocument())

    expect(getMyPlaySessions).toHaveBeenCalledTimes(2)
    expect(getMyPlaySessions).toHaveBeenLastCalledWith(2, 20)
    // 追加后条数 = 20 + 1，按钮消失
    expect(document.querySelectorAll('li')).toHaveLength(21)
    expect(screen.queryByRole('button', { name: '加载更多' })).toBeNull()
  })
})
