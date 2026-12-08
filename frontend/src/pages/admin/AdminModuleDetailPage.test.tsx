/**
 * 单模块详情页测试（useParams 取 moduleKey）：
 *   - 成功渲染：模块基本信息、能力表格、健康快照、生产差距全部露出；
 *     lastCheckedAt 是本次请求时刻时不出现「历史快照」警告
 *   - 空态：没有能力 / 后端没给健康快照，各自给出明确说明
 *   - 错误态：ApiError 的 message 直接显示，标题回落到路由里的 moduleKey
 *   - 过期快照：lastCheckedAt 是旧值时，必须明说「不是本次请求的时刻」，
 *     免得 IN_MEMORY / 端口看起来像此刻实测的
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import type { AdminModuleDetailView } from '../../types/view-models'
import { ApiError } from '../../types/api'

const detailFixture: AdminModuleDetailView = {
  moduleKey: 'AUTH',
  name: 'Auth',
  description: 'Auth management entry.',
  status: 'AVAILABLE',
  implemented: true,
  enabled: true,
  badgeCount: 4,
  targetApiBase: 'http://auth:8101',
  requiredRoles: ['ADMIN', 'OWNER'],
  capabilities: [
    {
      key: 'auth.users.list',
      type: 'QUERY',
      label: 'List users',
      riskLevel: 'LOW',
      available: true,
      targetApi: 'GET /api/v1/auth/admin/users',
    },
    {
      key: 'auth.users.role',
      type: 'WRITE',
      label: 'Change role',
      riskLevel: 'CRITICAL',
      available: false,
      targetRoute: '/admin/users',
    },
  ],
  health: {
    status: 'AVAILABLE',
    storageMode: 'POSTGRESQL',
    authMode: 'JWT',
    latencyMs: 42,
    port: 8101,
    degraded: false,
    lastCheckedAt: new Date().toISOString(),
    productionGaps: ['用户角色变更没写审计'],
  },
}

const getAdminModule = vi.fn<(moduleKey: string) => Promise<AdminModuleDetailView>>()

vi.mock('../../api/modules/admin', () => ({
  getAdminModule: (moduleKey: string) => getAdminModule(moduleKey),
}))

import { AdminModuleDetailPage } from './AdminModuleDetailPage'

function renderPage(moduleKey = 'AUTH') {
  return render(
    <MemoryRouter initialEntries={[`/admin/modules/${moduleKey}`]}>
      <Routes>
        <Route path="/admin/modules/:moduleKey" element={<AdminModuleDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('AdminModuleDetailPage 单模块详情', () => {
  beforeEach(() => {
    cleanup()
    getAdminModule.mockClear()
    getAdminModule.mockResolvedValue(detailFixture)
  })

  it('成功渲染：基本信息、能力表、健康快照与生产差距都露出', async () => {
    renderPage('AUTH')
    await waitFor(() => expect(screen.getByRole('heading', { name: 'Auth' })).toBeInTheDocument())

    expect(getAdminModule).toHaveBeenCalledWith('AUTH')

    const body = document.body.textContent ?? ''
    expect(body).toContain('Auth management entry.')
    expect(body).toContain('AVAILABLE')
    expect(body).toContain('http://auth:8101')
    expect(body).toContain('ADMIN / OWNER')
    // 能力（2）：Key / 类型 / 名称 / 风险 / 可用 / 目标
    expect(screen.getByText('能力（2）')).toBeInTheDocument()
    expect(body).toContain('auth.users.list')
    expect(body).toContain('QUERY')
    expect(body).toContain('List users')
    expect(body).toContain('LOW')
    expect(body).toContain('CRITICAL')
    expect(body).toContain('/admin/users') // targetRoute 兜底
    // 健康快照
    expect(body).toContain('POSTGRESQL')
    expect(body).toContain('42 ms')
    expect(body).toContain('8101')
    expect(body).toContain('JWT')
    // 生产差距不藏
    expect(body).toContain('用户角色变更没写审计')
    // 本次请求时刻 → 不该判成过期
    expect(body).not.toContain('不是本次请求的时刻')
  })

  it('空态：没有能力、后端没给健康快照时各给一句说明', async () => {
    getAdminModule.mockResolvedValue({
      moduleKey: 'PROFILE',
      name: 'Profile',
      status: 'AVAILABLE',
      capabilities: [],
      health: undefined,
      requiredRoles: [],
      targetApiBase: undefined,
    })
    renderPage('PROFILE')
    await waitFor(() => expect(screen.getByText('没有登记能力')).toBeInTheDocument())

    expect(screen.getByText('后端没有返回健康快照。')).toBeInTheDocument()
    const body = document.body.textContent ?? ''
    expect(body).toContain('（后端没给描述）')
    expect(body).toContain('能力（0）')
    expect(body).toContain('—') // 目标 API / 可用角色留空显示破折号
  })

  it('错误态：显示后端 message，标题回落到路由参数', async () => {
    getAdminModule.mockRejectedValue(new ApiError(40401, '模块不存在'))
    renderPage('NOPE')
    await waitFor(() => expect(screen.getByText('模块不存在')).toBeInTheDocument())

    expect((document.body.textContent ?? '')).toContain('NOPE')
    expect(screen.queryByText('能力（0）')).toBeNull()
  })

  it('过期快照：旧 lastCheckedAt 必须明说不是本次请求时刻', async () => {
    getAdminModule.mockResolvedValue({
      ...detailFixture,
      health: { ...detailFixture.health, lastCheckedAt: '2026-05-22T12:00:00Z' },
    })
    renderPage('AUTH')
    await waitFor(() => expect(screen.getByText(/不是本次请求的时刻/)).toBeInTheDocument())

    expect((document.body.textContent ?? '')).toContain('停在')
  })
})
