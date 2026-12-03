/**
 * 素材库 — 真实字段（coverAsset/author/category）、精选条、筛选参数、空态与错误态。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const items = [
  {
    materialId: 'mat-1',
    title: '雪原城堡',
    slug: 'snow-castle',
    featured: false,
    authorName: '落影',
    kind: 'BUILD_SCREENSHOT',
    category: '建筑',
    summary: '冬天的城堡截图。',
    licenseType: 'CC-BY',
  },
]

const featured = [
  {
    materialId: 'mat-featured',
    title: '出生点全景',
    slug: 'spawn',
    featured: true,
    authorName: 'Steve',
    kind: 'IMAGE',
    category: '建筑',
    licenseType: 'ORIGINAL',
  },
]

const getMaterials = vi.fn(async (_params?: Record<string, unknown>) => ({
  items,
  page: 1,
  pageSize: 12,
  total: items.length,
}))
const getFeaturedMaterials = vi.fn(async () => featured)
const getMaterialCategories = vi.fn(async () => [
  { categoryId: 'cat-builds', name: '建筑' },
])

vi.mock('../../api/modules/public', () => ({
  getMaterials: (params?: Record<string, unknown>) => getMaterials(params),
  getFeaturedMaterials: () => getFeaturedMaterials(),
  getMaterialCategories: () => getMaterialCategories(),
}))

import { MaterialListPage } from './MaterialListPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <MaterialListPage />
    </MemoryRouter>,
  )
}

describe('素材库', () => {
  beforeEach(() => {
    getMaterials.mockClear()
    getFeaturedMaterials.mockClear()
    getMaterials.mockResolvedValue({ items, page: 1, pageSize: 12, total: items.length })
    getFeaturedMaterials.mockResolvedValue(featured)
  })

  it('渲染精选条、素材标题、作者与中文类型', async () => {
    renderPage()
    expect(await screen.findByText('雪原城堡')).toBeTruthy()
    expect(await screen.findByText('出生点全景')).toBeTruthy()
    expect(screen.getByText('精选')).toBeTruthy()
    expect(screen.getByText('落影')).toBeTruthy()
    expect(screen.getAllByText('建筑截图').length).toBeGreaterThan(0)
    expect(screen.getByText('共 1 份公开素材')).toBeTruthy()
  })

  it('没有素材时说明投稿审核后才出现', async () => {
    getMaterials.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 })
    getFeaturedMaterials.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText('还没有公开素材')).toBeTruthy()
    expect(screen.getByText(/通过审核后/)).toBeTruthy()
  })

  it('切换类型筛选会把 kind 带进请求并回到第一页', async () => {
    renderPage()
    await screen.findByText('雪原城堡')
    fireEvent.change(screen.getByLabelText('按类型筛选'), { target: { value: 'VIDEO' } })
    await waitFor(() => {
      expect(getMaterials).toHaveBeenLastCalledWith(
        expect.objectContaining({ kind: 'VIDEO', page: 1 }),
      )
    })
  })

  it('接口失败时显示网络错误并可重试', async () => {
    getMaterials.mockRejectedValueOnce(new Error('boom'))
    renderPage()
    expect(await screen.findByText('网络异常，请检查连接后重试')).toBeTruthy()
    getMaterials.mockResolvedValueOnce({ items, page: 1, pageSize: 12, total: 1 })
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('雪原城堡')).toBeTruthy()
  })

  it('总数超过一页时渲染分页', async () => {
    getMaterials.mockResolvedValue({ items, page: 1, pageSize: 12, total: 30 })
    renderPage()
    expect(await screen.findByText('1 / 3')).toBeTruthy()
  })
})
