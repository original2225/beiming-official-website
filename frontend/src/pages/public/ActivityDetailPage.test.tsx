/**
 * 活动详情页 —— 内容渲染 + 权限/存在性两种不可看状态的区分。
 *
 * 断言口径：
 * · 49600（不存在 / 已下线）给「活动不存在或已下线」并回列表，不显示重试按钮；
 * · 41000/41001/41003（未登录 / 会话失效）给「需要登录后才能查看」并给登录入口；
 * · 其余错误才是「活动加载失败」+ 重试。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiError } from '../../types/api'

/** 相对时间夹具：写死日期过期后「报名开放中」断言会随运行日期变红 */
const base = (() => {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  return date.getTime()
})()
const at = (offsetDays: number, hours = 0) => new Date(base + offsetDays * 86_400_000 + hours * 3_600_000).toISOString()

const activity = {
  activityId: 'a-1',
  title: '冬季建筑比赛',
  summary: '以雪原为主题的自由建造。',
  description: '## 参赛说明\n\n作品需在活动结束前提交。',
  status: 'REGISTRATION_OPEN',
  type: 'BUILD',
  startAt: at(8),
  endAt: at(8, 2),
  registrationOpenAt: at(-1),
  registrationCloseAt: at(5),
  locationText: '创造服',
  capacity: 32,
  confirmedCount: 12,
  prevEvent: { activityId: 'a-0', title: '秋季跑酷', startAt: at(1) },
  nextEvent: { activityId: 'a-2', title: '春季园艺', startAt: at(20) },
}

const getActivityDetail = vi.fn(async (_id: string): Promise<unknown> => activity)

vi.mock('../../api/modules/public', () => ({
  getActivityDetail: (id: string) => getActivityDetail(id),
  getMyActivityRegistrations: async () => ({ items: [], page: 1, pageSize: 100, total: 0 }),
  createActivityRegistration: async () => ({}),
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
    getActivityDetail.mockReset()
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

  it('活动不存在（49600）时不显示重试，给回列表的入口', async () => {
    getActivityDetail.mockRejectedValue(new ApiError(49600, 'activity not found'))
    renderPage()

    expect(await screen.findByText('活动不存在')).toBeTruthy()
    expect(screen.getByRole('link', { name: '查看全部活动' }).getAttribute('href')).toBe('/activities')
    // 重试对一个 404 没有意义，不该出现
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    expect(screen.queryByText('活动加载失败')).toBeNull()
    // 也不许说成「已下线」：这两个状态的原因不一样
    expect(screen.queryByText('这个活动已下线')).toBeNull()
    // 也顺带确认没有给「上一篇 / 下一篇」把用户继续带进 404
    expect(screen.queryByRole('navigation', { name: '相邻内容' })).toBeNull()
  })

  it('活动已下线（49623）说成「这个活动已下线」，不说成不存在', async () => {
    getActivityDetail.mockRejectedValue(new ApiError(49623, 'activity is not published'))
    renderPage()

    expect(await screen.findByText('这个活动已下线')).toBeTruthy()
    expect(screen.queryByText('活动不存在')).toBeNull()
    expect(screen.getByRole('link', { name: '查看全部活动' }).getAttribute('href')).toBe('/activities')
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
    expect(screen.queryByText('活动加载失败')).toBeNull()
  })

  it('未登录（41000）区分成「需要登录后才能查看」，并给登录入口', async () => {
    getActivityDetail.mockRejectedValue(new ApiError(41000, 'unauthorized'))
    renderPage()

    expect(await screen.findByText('需要登录后才能查看')).toBeTruthy()
    expect(screen.getByRole('link', { name: '去登录' }).getAttribute('href')).toBe('/login')
    expect(screen.queryByText('活动不存在或已下线')).toBeNull()
    expect(screen.queryByRole('button', { name: '重试' })).toBeNull()
  })

  it('相邻活动取详情响应里的 prevEvent / nextEvent，不再另拉列表', async () => {
    renderPage()

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    const nav = screen.getByRole('navigation', { name: '相邻内容' })
    expect(nav.textContent).toContain('秋季跑酷')
    expect(nav.textContent).toContain('春季园艺')
    expect(screen.getByRole('link', { name: /秋季跑酷/ }).getAttribute('href')).toBe('/activities/a-0')
    expect(screen.getByRole('link', { name: /春季园艺/ }).getAttribute('href')).toBe('/activities/a-2')
  })

  it('时间线到头时两端都不渲染，不猜一条给用户点', async () => {
    getActivityDetail.mockResolvedValue({ ...activity, prevEvent: null, nextEvent: null })
    renderPage()

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: '相邻内容' })).toBeNull()
  })

  it('其他错误仍是「活动加载失败」并可重试', async () => {
    getActivityDetail.mockRejectedValueOnce(new ApiError(500, 'boom'))
    renderPage()

    expect(await screen.findByText('活动加载失败')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.queryByText('活动加载失败')).toBeNull()
  })
})
