/**
 * 指南中心 — 分类分组与顺序、关键字走接口、错误态重试、搜索空态。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '../../types/api'

const items = [
  {
    guideId: 'g-2',
    title: '2.411 全物品分类',
    slug: 'guide-vanilla-2-411-coding-allitems',
    category: '2-原版群组服',
    updatedAt: '2026-12-03T10:00:00Z',
    summary: '把箱子按类整理。',
    tags: ['红石', '分类'],
    pinned: false,
  },
  {
    guideId: 'g-1',
    title: '1.1 客户端安装',
    slug: 'guide-basic-1-1-client-install',
    category: '1-基本信息',
    updatedAt: '2026-12-03T10:00:00Z',
    summary: '下载启动器并导入整合包。',
    tags: ['安装'],
    pinned: true,
  },
]

const getGuides = vi.fn(async (_params?: Record<string, unknown>) => ({
  items,
  page: 1,
  pageSize: 100,
  total: items.length,
}))

vi.mock('../../api/modules/public', () => ({
  getGuides: (params?: Record<string, unknown>) => getGuides(params),
}))

import { GuideListPage } from './GuideListPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <GuideListPage />
    </MemoryRouter>,
  )
}

describe('指南中心', () => {
  beforeEach(() => {
    getGuides.mockClear()
    getGuides.mockResolvedValue({ items, page: 1, pageSize: 100, total: items.length })
  })

  it('按分类归组，分类按编号排序，置顶条目排在组首', async () => {
    renderPage()
    expect(await screen.findByText('1.1 客户端安装')).toBeTruthy()
    // 左侧目录保留完整分类名；右侧章节头拆成「章号 + 名称」两段（1 / 基本信息）
    expect(screen.getByText('1-基本信息')).toBeTruthy()
    expect(screen.getByText('2-原版群组服')).toBeTruthy()
    expect(screen.getAllByText('基本信息').length).toBe(1)
    expect(screen.getAllByText('原版群组服').length).toBe(1)
    expect(screen.getByText('置顶')).toBeTruthy()
    expect(screen.getByText('共 2 篇')).toBeTruthy()

    // 分类顺序：1-基本信息 在 2-原版群组服 之前
    const headings = screen.getAllByRole('heading', { level: 2 }).map((node) => node.textContent ?? '')
    expect(headings[0]).toContain('基本信息')
  })

  it('显示摘要与标签，方便扫读', async () => {
    renderPage()
    expect(await screen.findByText('把箱子按类整理。')).toBeTruthy()
    expect(screen.getByText('红石')).toBeTruthy()
  })

  it('搜索走接口 keyword，而不是本地过滤', async () => {
    renderPage()
    await screen.findByText('1.1 客户端安装')
    fireEvent.change(screen.getByLabelText('搜索指南'), { target: { value: '红石' } })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    await waitFor(() => {
      expect(getGuides).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyword: '红石', page: 1, pageSize: 100 }),
      )
    })
  })

  it('搜索无结果时说明并给出清除入口', async () => {
    renderPage()
    await screen.findByText('1.1 客户端安装')
    getGuides.mockResolvedValueOnce({ items: [], page: 1, pageSize: 100, total: 0 })
    fireEvent.change(screen.getByLabelText('搜索指南'), { target: { value: '不存在的词' } })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    expect(await screen.findByText('没有匹配的指南')).toBeTruthy()
    expect(screen.getByText(/不存在的词/)).toBeTruthy()
  })

  it('接口失败时显示错误并可重试', async () => {
    getGuides.mockRejectedValueOnce(new ApiError(-1, 'boom'))
    renderPage()
    expect(await screen.findByText('网络异常，请检查连接后重试')).toBeTruthy()
    getGuides.mockResolvedValueOnce({ items, page: 1, pageSize: 100, total: items.length })
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('1.1 客户端安装')).toBeTruthy()
  })

  it('没有任何指南时提示还没发布', async () => {
    getGuides.mockResolvedValue({ items: [], page: 1, pageSize: 100, total: 0 })
    renderPage()
    expect(await screen.findByText('还没有公开指南')).toBeTruthy()
  })
})
