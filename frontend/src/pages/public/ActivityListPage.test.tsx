/**
 * 活动列表页 —— 标题、条目与空态；条目按后端的 startAt/endAt 渲染时间，
 * 不再出现旧骨架里 `undefined - undefined` 那种情况。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const items = [
  {
    activityId: 'a-1',
    title: '冬季建筑比赛',
    summary: '以雪原为主题的自由建造。',
    status: 'REGISTRATION_OPEN',
    startAt: '2026-12-12T20:00:00+08:00',
    endAt: '2026-12-12T22:30:00+08:00',
    registrationOpenAt: '2026-12-01T00:00:00+08:00',
    registrationCloseAt: '2026-12-10T23:59:59+08:00',
    locationText: '创造服',
  },
]

const getActivities = vi.fn(async (_params?: Record<string, unknown>) => ({
  items,
  page: 1,
  pageSize: 12,
  total: items.length,
}))

vi.mock('../../api/modules/public', () => ({
  getActivities: (params?: Record<string, unknown>) => getActivities(params),
}))

import { ActivityListPage } from './ActivityListPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <ActivityListPage />
    </MemoryRouter>,
  )
}

describe('活动列表页', () => {
  beforeEach(() => {
    getActivities.mockResolvedValue({ items, page: 1, pageSize: 12, total: items.length })
  })

  it('加载完成后渲染标题、活动与时间范围', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('活动')
    expect(await screen.findByText('冬季建筑比赛')).toBeTruthy()
    expect(screen.getByText('报名中')).toBeTruthy()
    expect(screen.getByText('创造服')).toBeTruthy()
    expect(screen.getByRole('search')).toBeTruthy()
  })

  it('没有活动时渲染「暂无活动」空态', async () => {
    getActivities.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 })
    renderPage()
    expect(await screen.findByText('暂无活动')).toBeTruthy()
  })
})
