/**
 * 公告详情页 —— 锁住正文排版与空正文两种结果。
 * 正文里带 `## 标题`，顺带验证 Prose 把二级标题真的渲染成 h2（而不是原样露出井号）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const detail = {
  title: '冬季维护安排',
  summary: '本周六凌晨进行例行维护。',
  body: '## 维护窗口\n\n维护期间服务器将离线，请提前安排。',
  category: { categoryId: 'cat-1', name: '站点公告' },
  publishedAt: '2026-12-01T10:00:00+08:00',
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
}))

import { AnnouncementDetailPage } from './AnnouncementDetailPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/announcements/c-1']}>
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
    expect(screen.getByRole('navigation', { name: '面包屑' })).toBeTruthy()
  })

  it('正文为空时渲染「暂无正文」空态', async () => {
    getContentDetail.mockResolvedValue({ title: '空公告' })
    renderPage()
    expect(await screen.findByText('暂无正文')).toBeTruthy()
  })
})
