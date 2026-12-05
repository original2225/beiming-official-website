/**
 * 活动列表页 —— 三态（加载 / 失败可重试 / 空）与真实分页。
 *
 * 断言口径：
 * · 页码和总条数必须来自响应 total，不是本地 items.length；
 * · 筛选无结果和「库里就没有活动」是两套空态文案；
 * · 请求失败必须出错误态并能重试，不能渲染成「暂无活动」。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '../../types/api'

/** 用相对时间构造夹具：写死日期一旦过期，「报名中」断言就会随运行日期变红 */
const base = (() => {
  const date = new Date()
  date.setHours(12, 0, 0, 0)
  return date.getTime()
})()
const at = (offsetDays: number, hours = 0) => new Date(base + offsetDays * 86_400_000 + hours * 3_600_000).toISOString()

const items = [
  {
    activityId: 'a-1',
    title: '冬季建筑比赛',
    summary: '以雪原为主题的自由建造。',
    type: 'BUILD',
    status: 'REGISTRATION_OPEN',
    startAt: at(8),
    endAt: at(8, 2),
    registrationOpenAt: at(-1),
    registrationCloseAt: at(5),
    locationText: '创造服',
  },
]

const getActivities = vi.fn(async (_params?: Record<string, unknown>): Promise<unknown> => ({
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
    getActivities.mockReset()
    getActivities.mockResolvedValue({ items, page: 1, pageSize: 12, total: items.length })
  })

  it('加载完成后渲染标题、活动、报名状态与时间地点', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('活动')
    expect(await screen.findByText('冬季建筑比赛')).toBeTruthy()
    expect(screen.getByText('报名中')).toBeTruthy()
    expect(screen.getByText('创造服')).toBeTruthy()
    expect(screen.getByRole('search')).toBeTruthy()
  })

  it('请求真带 page / pageSize，页码按响应 total 渲染并可翻页', async () => {
    getActivities.mockResolvedValue({ items, page: 1, pageSize: 12, total: 25 })
    renderPage()

    await waitFor(() => expect(getActivities).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 12 })))
    expect(await screen.findByText(/共 25 个活动/)).toBeTruthy()
    expect(screen.getByText(/第 1 \/ 3 页/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))

    await waitFor(() => expect(getActivities).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, pageSize: 12 })))
    expect(await screen.findByText(/第 2 \/ 3 页/)).toBeTruthy()
  })

  it('检索后没有结果时给「没有匹配的活动」，与「暂无活动」区分', async () => {
    getActivities.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 })
    renderPage()
    expect(await screen.findByText('暂无活动')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('按活动名称检索'), { target: { value: '冰船' } })
    fireEvent.click(screen.getByRole('button', { name: '检索' }))

    expect(await screen.findByText('没有匹配的活动')).toBeTruthy()
    expect(screen.queryByText('暂无活动')).toBeNull()
    expect(getActivities).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '冰船' }))
  })

  it('类型筛选与排序都真正进请求参数，切换后从第一页重看', async () => {
    getActivities.mockResolvedValue({ items, page: 1, pageSize: 12, total: 25 })
    renderPage()
    await screen.findByText('冬季建筑比赛')

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    await waitFor(() => expect(getActivities).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })))

    fireEvent.click(screen.getByRole('button', { name: '红石' }))

    await waitFor(() =>
      expect(getActivities).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'REDSTONE', page: 1 })),
    )

    fireEvent.change(screen.getByLabelText('活动排序'), { target: { value: 'startAt_asc' } })

    await waitFor(() =>
      expect(getActivities).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'REDSTONE', sort: 'startAt_asc' })),
    )
  })

  it('加载失败出错误态并带重试，不会显示成空列表', async () => {
    getActivities.mockRejectedValueOnce(new ApiError(500, 'boom'))
    renderPage()

    expect(await screen.findByText('活动加载失败')).toBeTruthy()
    expect(screen.queryByText('暂无活动')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    expect(await screen.findByText('冬季建筑比赛')).toBeTruthy()
    expect(screen.queryByText('活动加载失败')).toBeNull()
  })
})
