/**
 * 活动详情页 —— 验证标题、报名窗口与正文；没有说明时给具体空态。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const activity = {
  activityId: 'a-1',
  title: '冬季建筑比赛',
  summary: '以雪原为主题的自由建造。',
  description: '## 参赛说明\n\n作品需在活动结束前提交。',
  status: 'REGISTRATION_OPEN',
  startAt: '2026-12-12T20:00:00+08:00',
  endAt: '2026-12-12T22:30:00+08:00',
  registrationOpenAt: '2026-12-01T00:00:00+08:00',
  registrationCloseAt: '2026-12-10T23:59:59+08:00',
  locationText: '创造服',
  capacity: 32,
  confirmedCount: 12,
}

const getActivityDetail = vi.fn(async (_id: string): Promise<unknown> => activity)
const getActivities = vi.fn(async (_params?: Record<string, unknown>) => ({
  items: [{ activityId: 'a-1', title: '冬季建筑比赛' }],
  page: 1,
  pageSize: 100,
  total: 1,
}))

vi.mock('../../api/modules/public', () => ({
  getActivityDetail: (id: string) => getActivityDetail(id),
  getActivities: (params?: Record<string, unknown>) => getActivities(params),
}))

import { ActivityDetailPage } from './ActivityDetailPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/activities/a-1']}>
      <Routes>
        <Route path="/activities/:id" element={<ActivityDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('活动详情页', () => {
  beforeEach(() => {
    getActivityDetail.mockResolvedValue(activity)
  })

  it('加载后渲染标题、报名信息与正文标题', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('冬季建筑比赛')
    expect(screen.getByText('报名开放中')).toBeTruthy()
    expect(screen.getByText('12 / 32')).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2, name: '参赛说明' })).toBeTruthy()
  })

  it('没有说明时渲染「暂无活动说明」空态', async () => {
    getActivityDetail.mockResolvedValue({ title: '空活动' })
    renderPage()
    expect(await screen.findByText('暂无活动说明')).toBeTruthy()
  })
})
