/**
 * 节点管理页测试：
 *   - 列表渲染节点名/ID/状态/接入地址，请求默认带分页与 updatedAt_desc
 *   - items 为空 → 「暂无节点」空态
 *   - 请求失败 → 错误态，重试后恢复
 *   - 翻页、状态筛选都会带新 page / status 重新请求
 *   - 点「指标」拉该节点指标快照；无快照显示空态，关闭面板后隐藏
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { OpsNode, OpsNodeMetric, PageResult, QueryParams } from '../../api/modules/ops'

function makeNode(overrides: Partial<OpsNode> = {}): OpsNode {
  return {
    nodeId: 'node-1',
    displayName: '节点-甲',
    status: 'ONLINE',
    endpointSummary: '10.0.0.5:9100',
    version: '1.2.3',
    capabilities: ['DOCKER'],
    labels: { zone: 'cn-east' },
    lastHeartbeatAt: '2026-12-01T10:00:00Z',
    lastSeenRequestId: 'req-1',
    tokenDigest: 'sha256:abcd',
    createdBy: 'u-admin',
    updatedBy: 'u-admin',
    createdAt: '2026-11-01T08:00:00Z',
    updatedAt: '2026-12-01T10:05:00Z',
    ...overrides,
  }
}

function makeNodePage(overrides: Partial<PageResult<OpsNode>> = {}): PageResult<OpsNode> {
  return {
    items: [makeNode()],
    page: 1,
    pageSize: 20,
    total: 45,
    ...overrides,
  }
}

function makeMetric(overrides: Partial<OpsNodeMetric> = {}): OpsNodeMetric {
  return {
    snapshotId: 'snap-1',
    nodeId: 'node-1',
    cpuUsagePercent: 42.5,
    memoryUsagePercent: 63.2,
    diskUsagePercent: 71,
    networkRxBytes: 1024,
    networkTxBytes: 2048,
    collectedAt: '2026-12-01T10:00:00Z',
    degraded: false,
    ...overrides,
  }
}

const getOpsNodes = vi.fn(async (_params?: QueryParams) => makeNodePage())
const getOpsNodeMetrics = vi.fn(async (_nodeId: string) => makeMetric())

vi.mock('../../api/modules/ops', () => ({
  getOpsNodes: (params?: QueryParams) => getOpsNodes(params),
  getOpsNodeMetrics: (nodeId: string) => getOpsNodeMetrics(nodeId),
}))

import { OpsNodesPage } from './OpsNodesPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <OpsNodesPage />
    </MemoryRouter>,
  )
}

describe('OpsNodesPage 节点管理', () => {
  beforeEach(() => {
    cleanup()
    getOpsNodes.mockClear()
    getOpsNodeMetrics.mockClear()
    getOpsNodes.mockImplementation(async () => makeNodePage())
    getOpsNodeMetrics.mockImplementation(async () => makeMetric())
  })

  it('加载后渲染节点行，首次请求带默认分页与排序', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点-甲')).toBeInTheDocument())

    const table = within(screen.getByRole('table'))
    expect(table.getByText('node-1')).toBeInTheDocument()
    expect(table.getByText('ONLINE')).toBeInTheDocument()
    expect(table.getByText('10.0.0.5:9100')).toBeInTheDocument()
    expect(table.getByText('1.2.3')).toBeInTheDocument()

    expect(screen.getByText('1 / 3')).toBeInTheDocument()

    const first = getOpsNodes.mock.calls[0][0]
    expect(first?.page).toBe(1)
    expect(first?.pageSize).toBe(20)
    expect(first?.sort).toBe('updatedAt_desc')
    expect(first?.status).toBeUndefined()
    expect(first?.keyword).toBeUndefined()
  })

  it('items 为空显示「暂无节点」空态', async () => {
    getOpsNodes.mockImplementation(async () => makeNodePage({ items: [], total: 0 }))

    renderPage()

    await waitFor(() => expect(screen.getByText('暂无节点')).toBeInTheDocument())
    expect(screen.getByText('还没有注册任何运维节点。')).toBeInTheDocument()
    expect(screen.queryByRole('table')).toBeNull()
  })

  it('请求失败显示错误态，点重试后恢复', async () => {
    getOpsNodes.mockRejectedValueOnce(new Error('节点接口 500'))

    renderPage()

    await waitFor(() => expect(screen.getByText(/节点接口 500/)).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    await waitFor(() => expect(screen.getByText('节点-甲')).toBeInTheDocument())
    expect(screen.queryByText(/节点接口 500/)).toBeNull()
    expect(getOpsNodes).toHaveBeenCalledTimes(2)
  })

  it('点「下一页」带 page=2 重新请求', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点-甲')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '下一页' }))

    await waitFor(() => expect(getOpsNodes.mock.calls.some((c) => c[0]?.page === 2)).toBe(true))
  })

  it('切换状态筛选带 status 重新请求', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点-甲')).toBeInTheDocument())
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'OFFLINE' } })

    await waitFor(() =>
      expect(getOpsNodes.mock.calls.some((c) => c[0]?.status === 'OFFLINE' && c[0]?.page === 1)).toBe(true),
    )
  })

  it('点「指标」拉取该节点快照并展示三项占用率，关闭后收起', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点-甲')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '指标' }))

    await waitFor(() => expect(screen.getByText('节点指标 · node-1')).toBeInTheDocument())
    expect(getOpsNodeMetrics).toHaveBeenCalledWith('node-1')
    expect(screen.getByText('42.5%')).toBeInTheDocument()
    expect(screen.getByText('63.2%')).toBeInTheDocument()
    expect(screen.getByText('71.0%')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '关闭' }))
    await waitFor(() => expect(screen.queryByText('节点指标 · node-1')).toBeNull())
  })

  it('节点无指标快照时显示等待心跳上报的空态', async () => {
    getOpsNodeMetrics.mockImplementation(async () => makeMetric({ cpuUsagePercent: undefined }))

    renderPage()

    await waitFor(() => expect(screen.getByText('节点-甲')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '指标' }))

    await waitFor(() =>
      expect(screen.getByText('该节点暂时没有指标快照，等待节点心跳上报。')).toBeInTheDocument(),
    )
  })
})
