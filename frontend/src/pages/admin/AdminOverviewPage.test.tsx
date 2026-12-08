/**
 * 后台概览页测试：
 *   - 成功渲染：待办三档、指标（整数 / 小数 / null 降级 / unit=count 不加后缀）、
 *     模块中文名与状态中文、未知 key 回落后端 name、外部执行器状态与生成时刻
 *   - 空态：modules 为空时显示「暂无模块索引」，不是白屏
 *   - 请求失败：页面不把失败伪装成空态（不出现「暂无模块索引」），也不残留加载态
 *
 * 指标 value=null 表示源模块降级、聚合值不可用，页面必须显示「—」而不是 0 —— 断言钉住这点。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { AdminOverviewView } from '../../types/view-models'
import { ApiError } from '../../types/api'

const overviewFixture: AdminOverviewView = {
  todoSummary: { total: 7, critical: 2, high: 3 },
  metrics: [
    { metricKey: 'whitelist.pendingReview', label: 'Pending whitelist', value: 5 },
    { metricKey: 'profile.membersTotal', label: 'Members total', value: 3.5 },
    { metricKey: 'alerting.openAlerts', label: 'Open alerts', value: null, degraded: true },
    { metricKey: 'serverStatus.openOutages', label: 'Open outages', value: 2, unit: 'count' },
    { metricKey: 'legacy.unknownMetric', label: '后端新指标原文', value: 9 },
  ],
  modules: [
    { moduleKey: 'AUTH', name: 'Auth', status: 'AVAILABLE' },
    { moduleKey: 'PROFILE', name: 'Profile', status: 'DEGRADED' },
    { moduleKey: 'SOMETHING_NEW', name: 'Raw Module', status: 'UNKNOWN' },
  ],
  externalExecutorStatus: 'CONNECTED',
  generatedAt: '2026-12-09T01:00:00Z',
}

const getAdminOverview = vi.fn<() => Promise<AdminOverviewView>>()

vi.mock('../../api/modules/admin', () => ({
  getAdminOverview: () => getAdminOverview(),
}))

import { AdminOverviewPage } from './AdminOverviewPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminOverviewPage />
    </MemoryRouter>,
  )
}

describe('AdminOverviewPage 后台概览', () => {
  beforeEach(() => {
    cleanup()
    getAdminOverview.mockClear()
    getAdminOverview.mockResolvedValue(overviewFixture)
  })

  it('成功渲染：待办三档、指标、模块中文状态与外部执行器', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('模块状态（3）')).toBeInTheDocument())

    const body = document.body.textContent ?? ''
    // 待办三档
    expect(body).toContain('待办总数')
    expect(body).toContain('严重')
    // 指标：整数原样、小数保留一位、null 降级显示「—」、unit=count 不加后缀
    expect(screen.getByText('待审核白名单')).toBeInTheDocument()
    expect(screen.getByText('5')).toBeInTheDocument()
    expect(screen.getByText('3.5')).toBeInTheDocument()
    expect(screen.getByText('—')).toBeInTheDocument()
    expect(screen.getByText('未恢复的故障')).toBeInTheDocument()
    // unit=count 不加后缀：卡片里只有裸数字 2
    expect(screen.getByText('未恢复的故障').parentElement?.textContent).toContain('2')
    // 没覆盖的 metricKey 回落后端 label，不显示空白
    expect(screen.getByText('后端新指标原文')).toBeInTheDocument()

    // 模块名走 MODULE_KEY_LABELS，未知 key 回落 name
    expect(screen.getByText('账号认证')).toBeInTheDocument()
    expect(screen.getByText('个人档案')).toBeInTheDocument()
    expect(screen.getByText('Raw Module')).toBeInTheDocument()
    // 状态枚举翻中文
    expect(screen.getByText('可用')).toBeInTheDocument()
    expect(screen.getByText('降级')).toBeInTheDocument()
    expect(screen.getByText('未知')).toBeInTheDocument()

    // 外部执行器 + 生成时刻
    expect(body).toContain('外部执行器：已连接')
    expect(body).toContain('生成于 2026-12-09T01:00:00Z')
    expect(getAdminOverview).toHaveBeenCalledTimes(1)
  })

  it('空态：没有模块索引时显示「暂无模块索引」', async () => {
    getAdminOverview.mockResolvedValue({ modules: [], metrics: [] })
    renderPage()
    await waitFor(() => expect(screen.getByText('暂无模块索引')).toBeInTheDocument())
    expect(screen.getByText('模块状态（0）')).toBeInTheDocument()
    // 没有 todoSummary 时不渲染待办卡片
    expect(screen.queryByText('待办总数')).toBeNull()
  })

  it('请求失败：不冒充空态，加载态收干净', async () => {
    getAdminOverview.mockRejectedValue(new ApiError(50001, '聚合失败'))
    renderPage()
    await waitFor(() => expect(screen.queryByText('加载中...')).toBeNull())

    expect(screen.getByText('后台概览')).toBeInTheDocument()
    // 失败时 overview 为 null：既不该出现模块列表，也不该出现「暂无模块索引」这种假空态
    expect(screen.queryByText('暂无模块索引')).toBeNull()
    expect(screen.queryByText(/模块状态（/)).toBeNull()
    expect(getAdminOverview).toHaveBeenCalledTimes(1)
  })
})
