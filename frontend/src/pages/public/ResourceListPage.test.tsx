/**
 * 资源中心 — 真实字段（category 对象 / latestVersion / downloadAvailable / visibility）、
 * 类型筛选、空态、错误态、分页。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const items = [
  {
    resourceId: 'res-1',
    title: '生存客户端整合',
    slug: 'client-pack',
    category: '客户端',
    version: '1.2.0',
    latestVersionName: '1.2.0',
    downloads: 0,
    type: 'CLIENT_PACK',
    visibility: 'PUBLIC',
    summary: '开箱即用的整合包。',
    downloadAvailable: true,
  },
  {
    resourceId: 'res-2',
    title: '服务器规则文档',
    slug: 'rules',
    category: '文档',
    version: '',
    downloads: 0,
    type: 'RULE_DOCUMENT',
    visibility: 'AUTHENTICATED',
    summary: '入服前先读。',
    downloadAvailable: false,
  },
]

const getResources = vi.fn(async (_params?: Record<string, unknown>) => ({
  items,
  page: 1,
  pageSize: 12,
  total: items.length,
}))

vi.mock('../../api/modules/public', () => ({
  getResources: (params?: Record<string, unknown>) => getResources(params),
  getResourceCategories: async () => ({
    items: [{ categoryId: 'cat-client', name: '客户端' }],
  }),
}))

import { ResourceListPage } from './ResourceListPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <ResourceListPage />
    </MemoryRouter>,
  )
}

describe('资源中心', () => {
  beforeEach(() => {
    getResources.mockClear()
    getResources.mockResolvedValue({ items, page: 1, pageSize: 12, total: items.length })
  })

  it('渲染标题、类型中文、可下载状态与「需登录」徽标', async () => {
    renderPage()
    expect(await screen.findByText('生存客户端整合')).toBeTruthy()
    expect(screen.getAllByText('客户端整合').length).toBeGreaterThan(0)
    expect(screen.getAllByText(/可下载/).length).toBeGreaterThan(0)
    expect(screen.getAllByText(/暂无下载/).length).toBeGreaterThan(0)
    expect(screen.getByText('需登录')).toBeTruthy()
    expect(screen.getByText('共 2 份资源')).toBeTruthy()
  })

  it('没有资源时给出说明而不是空白', async () => {
    getResources.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 })
    renderPage()
    expect(await screen.findByText('还没有公开资源')).toBeTruthy()
  })

  it('切换类型筛选会把 type 带进请求', async () => {
    renderPage()
    await screen.findByText('生存客户端整合')
    fireEvent.change(screen.getByLabelText('按类型筛选'), { target: { value: 'MAP_FILE' } })
    await waitFor(() => {
      expect(getResources).toHaveBeenLastCalledWith(
        expect.objectContaining({ type: 'MAP_FILE', page: 1 }),
      )
    })
  })

  it('接口失败时显示网络错误并可重试', async () => {
    getResources.mockRejectedValueOnce(new Error('boom'))
    renderPage()
    expect(await screen.findByText('网络异常，请检查连接后重试')).toBeTruthy()
    getResources.mockResolvedValueOnce({ items, page: 1, pageSize: 12, total: 2 })
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('生存客户端整合')).toBeTruthy()
  })

  it('总数超过一页时渲染分页', async () => {
    getResources.mockResolvedValue({ items, page: 1, pageSize: 12, total: 40 })
    renderPage()
    expect(await screen.findByText('1 / 4')).toBeTruthy()
  })

  /**
   * 2026-12-26 补：排序此前「后端支持、前端没接」（花蝉要求资源库全量回归时发现的）。
   * 切排序要把 sort 带进请求并回第一页，别只改本地数组——那会让翻页、筛选与排序互相打架。
   */
  it('切换排序方式把 sort 带进请求并回到第一页', async () => {
    renderPage()
    await screen.findByText('生存客户端整合')

    fireEvent.change(screen.getByLabelText('排序方式'), { target: { value: 'title_asc' } })
    await waitFor(() => {
      expect(getResources).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'title_asc', page: 1 }),
      )
    })

    fireEvent.change(screen.getByLabelText('排序方式'), { target: { value: 'downloadUpdatedAt_desc' } })
    await waitFor(() => {
      expect(getResources).toHaveBeenLastCalledWith(
        expect.objectContaining({ sort: 'downloadUpdatedAt_desc', page: 1 }),
      )
    })
  })
})
