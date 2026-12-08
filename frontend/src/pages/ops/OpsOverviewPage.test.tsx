/**
 * 运维总览页测试：
 *   - 成功加载渲染六项指标、模块运行态、未补齐项与最近审计
 *   - 审计为空 + 运行态请求失败 → 两个空态文案
 *   - 概览请求失败 → 错误态，重试后恢复，且运行态一并重新拉取
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

import type { OpsOverview, OpsSummary } from '../../api/modules/ops'

function makeOverview(overrides: Partial<OpsOverview> = {}): OpsOverview {
  return {
    nodesTotal: 7,
    onlineNodesTotal: 5,
    offlineNodesTotal: 2,
    assetsTotal: 31,
    pendingApprovalsTotal: 3,
    runningTasksTotal: 4,
    degradedModules: [],
    recentAudits: [
      {
        id: 'audit-1',
        requestId: 'req-1',
        actorUserId: 'u-admin',
        actorRole: 'ADMIN',
        actorPermissions: ['ops:read'],
        targetType: 'NODE',
        targetId: 'node-1',
        action: '重启节点',
        riskLevel: 'HIGH',
        reason: null,
        result: 'SUCCESS',
        failureReason: null,
        createdAt: '2026-12-01T10:00:00Z',
      },
    ],
    generatedFor: 'ops-console',
    ...overrides,
  }
}

function makeSummary(overrides: Partial<OpsSummary> = {}): OpsSummary {
  return {
    service: 'ops-control',
    port: 8135,
    storageMode: 'POSTGRESQL_PRIMARY',
    authMode: 'JWT',
    adminAdapterMode: 'DIRECT',
    nodeAdapterMode: 'IN_MEMORY',
    externalExecutorConnected: true,
    nodesTotal: 7,
    assetsTotal: 31,
    tasksTotal: 9,
    pendingApprovalsTotal: 3,
    productionGaps: ['审计日志外部存储未接入'],
    lastHeartbeatAt: '2026-12-01T10:00:00Z',
    lastAuditAt: '2026-12-01T09:30:00Z',
    ...overrides,
  }
}

const getOpsOverview = vi.fn(async () => makeOverview())
const getOpsSummary = vi.fn(async () => makeSummary())

vi.mock('../../api/modules/ops', () => ({
  getOpsOverview: () => getOpsOverview(),
  getOpsSummary: () => getOpsSummary(),
}))

import { OpsOverviewPage } from './OpsOverviewPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <OpsOverviewPage />
    </MemoryRouter>,
  )
}

describe('OpsOverviewPage 运维总览', () => {
  beforeEach(() => {
    cleanup()
    getOpsOverview.mockClear()
    getOpsSummary.mockClear()
    getOpsOverview.mockImplementation(async () => makeOverview())
    getOpsSummary.mockImplementation(async () => makeSummary())
  })

  it('加载后渲染指标、模块运行态、未补齐项与最近审计', async () => {
    renderPage()

    await waitFor(() => expect(screen.getByText('节点总数')).toBeInTheDocument())
    expect(screen.getByText('31')).toBeInTheDocument() // 资产总数
    expect(screen.getByText('待审批')).toBeInTheDocument()
    expect(screen.getByText('高风险任务')).toBeInTheDocument()

    expect(screen.getByText('ops-control')).toBeInTheDocument()
    expect(screen.getByText('8135')).toBeInTheDocument()
    expect(screen.getByText('POSTGRESQL_PRIMARY')).toBeInTheDocument()
    expect(screen.getByText('IN_MEMORY')).toBeInTheDocument()
    expect(screen.getByText('已连接')).toBeInTheDocument()

    expect(screen.getByText('未补齐项（后端如实上报）')).toBeInTheDocument()
    expect(screen.getByText('审计日志外部存储未接入')).toBeInTheDocument()

    expect(screen.getByText('重启节点')).toBeInTheDocument()
    expect(screen.getByText(/u-admin · NODE\/node-1/)).toBeInTheDocument()
  })

  it('审计为空显示「暂无审计记录」，运行态失败显示「运行态未加载」', async () => {
    getOpsOverview.mockImplementation(async () => makeOverview({ recentAudits: [] }))
    getOpsSummary.mockImplementation(async () => {
      throw new Error('运行态接口 503')
    })

    renderPage()

    await waitFor(() => expect(screen.getByText('暂无审计记录')).toBeInTheDocument())
    expect(screen.getByText('运行态未加载')).toBeInTheDocument()
    // 运行态失败时不该冒出未补齐项块
    expect(screen.queryByText('未补齐项（后端如实上报）')).toBeNull()
  })

  it('概览请求失败显示错误态，点重试后恢复', async () => {
    getOpsOverview.mockRejectedValueOnce(new Error('概览接口 500'))

    renderPage()

    await waitFor(() => expect(screen.getByText(/概览接口 500/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    await waitFor(() => expect(screen.getByText('节点总数')).toBeInTheDocument())
    expect(screen.queryByText(/概览接口 500/)).toBeNull()
    expect(getOpsOverview).toHaveBeenCalledTimes(2)
  })

  it('重试时运行态也一并重新拉取', async () => {
    getOpsOverview.mockRejectedValueOnce(new Error('概览接口 502'))

    renderPage()

    await waitFor(() => expect(screen.getByText(/概览接口 502/)).toBeInTheDocument())
    expect(getOpsSummary).toHaveBeenCalledTimes(1)

    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    await waitFor(() => expect(getOpsSummary).toHaveBeenCalledTimes(2))
    await waitFor(() => expect(screen.getByText('ops-control')).toBeInTheDocument())
  })
})
