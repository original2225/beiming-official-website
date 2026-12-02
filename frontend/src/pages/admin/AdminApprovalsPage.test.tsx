/**
 * 审核台测试：
 *   - 队列为空时必须明确写「没有待审核的申请」，不能出现示例申请人
 *   - 驳回没有理由时必须拦住，不能把空理由发给后端（后端也会 400）
 *   - 点选理由模板后可以正常提交，请求体带 reviewComment 与审计 reason
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const pendingApplication = {
  applicationId: 'app-pending-1',
  displayNameSnapshot: '新人甲',
  minecraftBindingSnapshot: { minecraftId: 'NewbieA' },
  serverType: 'SURVIVAL',
  qqGroupNickname: '甲甲',
  reviewDirection: 'SURVIVAL',
  status: 'PENDING_REVIEW',
  submittedAt: '2026-12-02T09:00:00Z',
  createdAt: '2026-12-02T08:00:00Z',
}

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 }
const pendingPage = { items: [pendingApplication], page: 1, pageSize: 20, total: 1 }

let queueMode: 'empty' | 'one' = 'empty'

const getAdminWhitelistApplications = vi.fn(async (params?: Record<string, string | number | undefined>) => {
  if (queueMode === 'one' && params?.status === 'PENDING_REVIEW') return pendingPage
  return emptyPage
})
const getAdminWhitelistApplication = vi.fn(async (_applicationId: string) => pendingApplication)
const approveWhitelistApplication = vi.fn(async (_applicationId: string, _body: unknown) => ({
  ...pendingApplication,
  status: 'APPROVED',
}))
const rejectWhitelistApplication = vi.fn(async (_applicationId: string, _body: unknown) => ({
  ...pendingApplication,
  status: 'REJECTED',
}))
const requestWhitelistSupplement = vi.fn(async (_applicationId: string, _body: unknown) => ({
  ...pendingApplication,
  status: 'NEEDS_SUPPLEMENT',
}))
const getAdminExamSession = vi.fn(async (_sessionId: string) => ({ sessionId: 'exam-1' }))

vi.mock('../../api/modules/account', () => ({
  getAdminWhitelistApplications: (params?: Record<string, string | number | undefined>) =>
    getAdminWhitelistApplications(params),
  getAdminWhitelistApplication: (applicationId: string) => getAdminWhitelistApplication(applicationId),
  approveWhitelistApplication: (applicationId: string, body: unknown) =>
    approveWhitelistApplication(applicationId, body),
  rejectWhitelistApplication: (applicationId: string, body: unknown) =>
    rejectWhitelistApplication(applicationId, body),
  requestWhitelistSupplement: (applicationId: string, body: unknown) =>
    requestWhitelistSupplement(applicationId, body),
  getAdminExamSession: (sessionId: string) => getAdminExamSession(sessionId),
}))

vi.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({ userId: 'usr_admin', role: 'ADMIN', username: 'admin' }),
}))

import { AdminApprovalsPage } from './AdminApprovalsPage'

describe('AdminApprovalsPage 审核台', () => {
  beforeEach(() => {
    cleanup()
    queueMode = 'empty'
    getAdminWhitelistApplications.mockClear()
    getAdminWhitelistApplication.mockClear()
    approveWhitelistApplication.mockClear()
    rejectWhitelistApplication.mockClear()
    requestWhitelistSupplement.mockClear()
  })

  it('队列为空时明确显示「没有待审核的申请」', async () => {
    render(<MemoryRouter><AdminApprovalsPage /></MemoryRouter>)
    expect(await screen.findByText('没有待审核的申请')).toBeTruthy()
    expect(screen.queryByText(/新人甲/)).toBeNull()
  })

  it('驳回没有填写理由时拦住提交，不调用驳回接口', async () => {
    queueMode = 'one'
    render(<MemoryRouter><AdminApprovalsPage /></MemoryRouter>)

    fireEvent.click(await screen.findByText(/新人甲/))
    expect(await screen.findByText('原版生电服')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '驳回' }))
    fireEvent.click(screen.getByRole('button', { name: '确认驳回' }))

    expect(await screen.findByText('驳回必须填写理由。')).toBeTruthy()
    expect(rejectWhitelistApplication).not.toHaveBeenCalled()
  })

  it('点选常用理由后可以提交驳回，理由与审计原因都带上', async () => {
    queueMode = 'one'
    render(<MemoryRouter><AdminApprovalsPage /></MemoryRouter>)

    fireEvent.click(await screen.findByText(/新人甲/))
    fireEvent.click(await screen.findByRole('button', { name: '驳回' }))

    const template = '考核成绩未达到通过标准，请复习服规后重新参加考核。'
    fireEvent.click(screen.getByRole('button', { name: template }))
    fireEvent.click(screen.getByRole('button', { name: '确认驳回' }))

    await waitFor(() => {
      expect(rejectWhitelistApplication).toHaveBeenCalledWith('app-pending-1', {
        reviewComment: template,
        reason: '白名单审核驳回',
      })
    })
  })
})
