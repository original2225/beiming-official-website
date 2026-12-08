/**
 * 操作日志页 — 统计与筛选。
 *
 * 这页只读，最容易被写坏的地方是「结果 / 风险」这两个筛选：后端给的是 SUCCESS / FAILED
 * 和 LOW…CRITICAL，写错成中文或小写就永远筛不出东西。
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const logs = [
  {
    id: 'audit-1',
    sourceModule: 'ACTIVITY',
    action: 'ACTIVITY_RESULT_PUBLISHED',
    targetType: 'ACTIVITY',
    targetId: 'activity-1',
    actorDisplayName: 'admin',
    actorRole: 'ADMIN',
    riskLevel: 'MEDIUM',
    result: 'SUCCESS',
    reasonSummary: 'sanitized reason',
    createdAt: '2026-05-22T12:00:00Z',
  },
  {
    id: 'audit-2',
    sourceModule: 'AUTH',
    action: 'AUTH_LOGIN_FAILED',
    targetType: 'AUTH_USER',
    targetId: 'usr_1',
    actorDisplayName: 'someone',
    actorRole: 'USER',
    riskLevel: 'HIGH',
    result: 'FAILED',
    failureReason: 'bad credentials',
    createdAt: '2026-05-22T13:00:00Z',
  },
]

vi.mock('../../api/modules/admin', () => ({
  getAdminAuditLogs: vi.fn(async () => ({ items: logs, page: 1, pageSize: 100, total: logs.length })),
}))

import { AdminAuditLogsPage } from './AdminAuditLogsPage'

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminAuditLogsPage />
    </MemoryRouter>,
  )

describe('操作日志页', () => {
  afterEach(() => cleanup())

  it('渲染成功与失败两条并给出统计', async () => {
    renderPage()
    await waitFor(() => {
      // 2026-12-08 中文化：已知动作码译成中文，原码挂 title。
      expect(screen.getByText('发布活动结果')).toBeTruthy()
    }, { timeout: 5000 })
    const body = document.body.textContent ?? ''
    // 未收录的动作码原样显示（宁可露英文也别翻错）—— AUTH_LOGIN_FAILED 就不在表里。
    expect(body).toContain('AUTH_LOGIN_FAILED')
    // 中文文案之外，原码必须还能查到：排查是按英文码搜的。
    expect(screen.getByTitle('ACTIVITY_RESULT_PUBLISHED')).toBeTruthy()
    expect(body).toContain('审计总数')
    expect(body).toContain('成功')
    expect(body).toContain('失败')
  })

  it('按结果筛选成 FAILED 后只剩失败那条', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getByText('发布活动结果')).toBeTruthy()
    }, { timeout: 5000 })
    const select = screen.getByLabelText('结果') as HTMLSelectElement
    select.value = 'FAILED'
    select.dispatchEvent(new Event('change', { bubbles: true }))
    await waitFor(() => {
      expect(screen.queryByText('发布活动结果')).toBeNull()
    })
    expect(screen.getByText('AUTH_LOGIN_FAILED')).toBeTruthy()
  })
})
