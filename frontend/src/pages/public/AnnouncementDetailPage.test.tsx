/**
 * 公告详情页 —— 锁住正文排版、空正文，以及「不存在 / 不再公开」两种错误态。
 * 正文里带 `## 标题`，顺带验证 Prose 把二级标题真的渲染成 h2（而不是原样露出井号）。
 * 详情字段按 ContentModule.detailMap() 的真实形状给：分类与标签是对象，正文只在 `body`。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiError } from '../../types/api'

const detail = {
  contentId: 'c-1',
  type: 'ANNOUNCEMENT',
  slug: 'winter-maintenance',
  title: '冬季维护安排',
  summary: '本周六凌晨进行例行维护。',
  body: '## 维护窗口\n\n维护期间服务器将离线，请提前安排。',
  category: { categoryId: 'cat-1', name: '站点公告' },
  tags: [{ tagId: 't-1', name: '维护' }],
  publishedAt: '2026-12-01T10:00:00+08:00',
  updatedAt: '2026-12-01T10:00:00+08:00',
  authorDisplayName: '运营组',
}

const getContentDetail = vi.fn(async (_id: string): Promise<unknown> => detail)
const getContentItems = vi.fn(async (_params?: Record<string, unknown>) => ({
  items: [{ contentId: 'c-1', title: '冬季维护安排' }],
  page: 1,
  pageSize: 100,
  total: 1,
}))

vi.mock('../../api/modules/public', () => ({
  getContentDetail: (id: string) => getContentDetail(id),
  getContentItems: (params?: Record<string, unknown>) => getContentItems(params),
  // 编辑抽屉要读「适用范围」分类；不 mock 会在 openEditor 前就抛 undefined
  getCategories: async () => ({ items: [] }),
}))

import { AnnouncementDetailPage } from './AnnouncementDetailPage'

function renderPage(state?: { title?: string }) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/announcements/c-1', state }]}>
      <Routes>
        <Route path="/announcements/:id" element={<AnnouncementDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('公告详情页', () => {
  beforeEach(() => {
    getContentDetail.mockResolvedValue(detail)
  })

  it('加载后渲染标题、分类与正文标题', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('冬季维护安排')
    expect(await screen.findByRole('heading', { level: 2 })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 2 }).textContent).toContain('维护窗口')
    expect(screen.getByText('站点公告')).toBeTruthy()
    // 后端 tags 是 [{tagId,name}] 对象数组，归一后应渲染成标签而非 [object Object]
    expect(screen.getByText('维护')).toBeTruthy()
    // 2026-12-04 起详情页顶部换成吸顶的返回胶囊（面包屑会跟着正文滚走）
    expect(screen.getByRole('link', { name: '返回公告' })).toBeTruthy()
  })

  it('正文为空时渲染「暂无正文」空态', async () => {
    getContentDetail.mockResolvedValue({ title: '空公告' })
    renderPage()
    expect(await screen.findByText('暂无正文')).toBeTruthy()
  })

  it('内容已下线（409/43412）显示「已下线或未到公开时间」，重试后能恢复', async () => {
    getContentDetail.mockRejectedValueOnce(new ApiError(43412, 'content is not publicly accessible'))
    // 从列表点进来时标题随 state 带过来：加载中可占位，失败后必须撤掉
    renderPage({ title: '冬季维护安排' })

    expect(await screen.findByText('这条公告已经下线，或者还没到公开时间。')).toBeTruthy()
    // 错误态不能只剩一句文案：重试入口与站内退路都要在
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
    expect(screen.getByText('先看看其他公告')).toBeTruthy()
    // 加载失败时不能把标题区留在页面上，否则看起来像加载成功了
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByText('站点公告')).toBeTruthy()
  })

  it('链接失效（404/43400）与「不再公开」给不同文案', async () => {
    getContentDetail.mockRejectedValueOnce(new ApiError(43400, 'content not found'))
    renderPage()
    expect(await screen.findByText('找不到这条公告，链接可能已经失效。')).toBeTruthy()
  })
})
