/**
 * 日历页 —— 锁住三件事：按月网格渲染、请求参数必须是 `YYYY-MM`、空月份给具体空态。
 * 月份参数写成 year+month 会被后端直接 400/40001，所以这里单独断言调用形状。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getCalendarMonth = vi.fn(async (_month: string): Promise<unknown> => ({
  month: '2026-12',
  timezone: 'Asia/Shanghai',
  items: [],
}))

vi.mock('../../api/modules/public', () => ({
  getCalendarMonth: (month: string) => getCalendarMonth(month),
}))

import { CalendarPage } from './CalendarPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <CalendarPage />
    </MemoryRouter>,
  )
}

describe('日历页', () => {
  beforeEach(() => {
    getCalendarMonth.mockResolvedValue({ month: '2026-12', timezone: 'Asia/Shanghai', items: [] })
  })

  it('渲染月网格，并按 YYYY-MM 请求当前月份', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('日程')
    expect(screen.getByRole('button', { name: '上一月' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '下一月' })).toBeTruthy()

    const now = new Date()
    const days = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
    // 首帧是 loading，网格要等接口回来才挂上
    expect((await screen.findAllByRole('gridcell')).length).toBe(days)
    expect(getCalendarMonth).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}$/))
  })

  it('本月没有日程时渲染「本月暂无日程」空态', async () => {
    getCalendarMonth.mockResolvedValue({ month: '2026-12', items: [] })
    renderPage()
    expect(await screen.findByText('本月暂无日程')).toBeTruthy()
  })
})
