/**
 * 公告列表页 —— 覆盖两件事：有数据时渲染标题与条目，无数据时给出具体空态文案。
 * 空态是产品要求的一部分（不能用浅灰小字糊弄），所以单独锁一条。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const items = [
  {
    contentId: 'c-1',
    title: '冬季维护安排',
    summary: '本周六凌晨进行例行维护，预计两小时。',
    category: { categoryId: 'cat-1', name: '站点公告' },
    publishedAt: '2026-12-01T10:00:00+08:00',
  },
]

const getContentItems = vi.fn(async (_params?: Record<string, unknown>) => ({
  items,
  page: 1,
  pageSize: 12,
  total: items.length,
}))

const getCategories = vi.fn(async () => ({
  items: [
    { categoryId: 'cat-1', name: '站点公告', slug: 'notice-site' },
    { categoryId: 'cat-2', name: '维护通知', slug: 'notice-maintain' },
  ],
}))

vi.mock('../../api/modules/public', () => ({
  getContentItems: (params?: Record<string, unknown>) => getContentItems(params),
  getCategories: () => getCategories(),
}))

import { AnnouncementListPage } from './AnnouncementListPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AnnouncementListPage />
    </MemoryRouter>,
  )
}

describe('公告列表页', () => {
  beforeEach(() => {
    getContentItems.mockResolvedValue({ items, page: 1, pageSize: 12, total: items.length })
    getCategories.mockResolvedValue({
      items: [
    { categoryId: 'cat-1', name: '站点公告', slug: 'notice-site' },
    { categoryId: 'cat-2', name: '维护通知', slug: 'notice-maintain' },
  ],
    })
  })

  it('加载完成后渲染页面标题、分类筛选与公告条目', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('公告')
    expect(await screen.findByText('冬季维护安排')).toBeTruthy()
    expect(screen.getByRole('group', { name: '按分类筛选' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '维护通知' })).toBeTruthy()
  })

  it('没有公告时渲染「暂无公告」空态', async () => {
    getContentItems.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 })
    renderPage()
    expect(await screen.findByText('暂无公告')).toBeTruthy()
  })
})
