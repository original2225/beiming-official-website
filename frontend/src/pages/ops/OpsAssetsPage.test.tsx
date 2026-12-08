/**
 * 资产管理页测试：
 *   - 列表渲染资产名/ID/类型/状态/归属模块，请求带默认分页
 *   - items 为空 → 「暂无资产」空态
 *   - 请求失败 → 错误态，重试后恢复
 *   - 搜索关键字与类型筛选都会重新请求
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { OpsAsset, PageResult, QueryParams } from '../../api/modules/ops'

function makeAsset(overrides: Partial<OpsAsset> = {}): OpsAsset {
  return {
    assetId: 'asset-1',
    nodeId: 'node-1',
    assetType: 'DOCKER_CONTAINER',
    displayName: '节点资产-甲',
    status: 'RUNNING',
    ownerModule: 'community',
    publicVisible: false,
    riskTags: ['ops'],
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
    ...overrides,
  }
}

function makeAssetPage(overrides: Partial<PageResult<OpsAsset>> = {}): PageResult<OpsAsset> {
  return {
    items: [makeAsset()],
    page: 1,
    pageSize: 20,
    total: 3,
    ...overrides,
  }
}

const getOpsAssets = vi.fn(async (_params?: QueryParams) => makeAssetPage())

vi.mock('../../api/modules/ops', () => ({
  getOpsAssets: (params?: QueryParams) => getOpsAssets(params),
}))

import { OpsAssetsPage } from './OpsAssetsPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <OpsAssetsPage />
    </MemoryRouter>,
  )
}

describe('OpsAssetsPage 资产管理', () => {
  beforeEach(() => {
    cleanup()
    getOpsAssets.mockClear()
    getOpsAssets.mockImplementation(async () => makeAssetPage())
  })

  it('加载后渲染资产行，首次请求带默认分页', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点资产-甲')).toBeInTheDocument())

    const table = within(screen.getByRole('table'))
    expect(table.getByText('asset-1')).toBeInTheDocument()
    expect(table.getByText('DOCKER_CONTAINER')).toBeInTheDocument()
    expect(table.getByText('RUNNING')).toBeInTheDocument()
    expect(table.getByText('community')).toBeInTheDocument()
    expect(table.getByText('node-1')).toBeInTheDocument()

    expect(screen.getByText('1 / 1')).toBeInTheDocument()

    const first = getOpsAssets.mock.calls[0][0]
    expect(first?.page).toBe(1)
    expect(first?.pageSize).toBe(20)
    expect(first?.assetType).toBeUndefined()
    expect(first?.keyword).toBeUndefined()
  })

  it('items 为空显示「暂无资产」空态', async () => {
    getOpsAssets.mockImplementation(async () => makeAssetPage({ items: [], total: 0 }))

    renderPage()

    await waitFor(() => expect(screen.getByText('暂无资产')).toBeInTheDocument())
    expect(screen.getByText('节点尚未上报任何资产快照。')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('请求失败显示错误态，点重试后恢复', async () => {
    getOpsAssets.mockRejectedValueOnce(new Error('资产接口 500'))

    renderPage()

    await waitFor(() => expect(screen.getByText(/资产接口 500/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    await waitFor(() => expect(screen.getByText('节点资产-甲')).toBeInTheDocument())
    expect(screen.queryByText(/资产接口 500/)).toBeNull()
    expect(getOpsAssets).toHaveBeenCalledTimes(2)
  })

  it('输入关键字与切换类型都会带新参数重新请求', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点资产-甲')).toBeInTheDocument())
    fireEvent.change(screen.getByPlaceholderText('搜索资产名称或 ID'), { target: { value: '存档' } })

    await waitFor(() => expect(getOpsAssets.mock.calls.some((c) => c[0]?.keyword === '存档')).toBe(true))

    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'VM' } })

    await waitFor(() => expect(getOpsAssets.mock.calls.some((c) => c[0]?.assetType === 'VM')).toBe(true))
  })
})
