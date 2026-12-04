/**
 * 审核台测试：
 *   - 队列为空时必须明确写「没有待审核的申请」，不能出现示例申请人
 *   - 驳回没有理由时必须拦住，不能把空理由发给后端（后端也会 400）
 *   - 点选理由模板后可以正常提交，请求体带 reviewComment 与审计 reason
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '../../types/api'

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

const secondApplication = {
  applicationId: 'app-pending-2',
  displayNameSnapshot: '新人乙',
  minecraftBindingSnapshot: { minecraftId: 'NewbieB' },
  serverType: 'SURVIVAL',
  qqGroupNickname: '乙乙',
  reviewDirection: 'SURVIVAL',
  status: 'PENDING_REVIEW',
  submittedAt: '2026-12-02T10:00:00Z',
  createdAt: '2026-12-02T09:30:00Z',
}

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 }
const pendingPage = { items: [pendingApplication], page: 1, pageSize: 20, total: 1 }
const twoPage = { items: [pendingApplication, secondApplication], page: 1, pageSize: 20, total: 2 }

let queueMode: 'empty' | 'one' | 'two' = 'empty'
/** 指定这个 id 的驳回请求失败，用来验证「部分失败时失败项不消失」。 */
let rejectFailureId: string | null = null

const getAdminWhitelistApplications = vi.fn(async (params?: Record<string, string | number | undefined>) => {
  // 2026-12-03：组件改成一次请求带逗号分隔的多个状态（PENDING_REVIEW,UNDER_REVIEW,...），
  // 所以这里按集合判断而不是全等 —— 否则 mock 一条都匹配不上，队列永远是空的。
  const statuses = String(params?.status ?? '').split(',')
  if (!statuses.includes('PENDING_REVIEW')) return emptyPage
  if (queueMode === 'one') return pendingPage
  if (queueMode === 'two') return twoPage
  return emptyPage
})
const getAdminWhitelistApplication = vi.fn(async (_applicationId: string) => pendingApplication)
const approveWhitelistApplication = vi.fn(async (_applicationId: string, _body: unknown) => ({
  ...pendingApplication,
  status: 'APPROVED',
}))
const rejectWhitelistApplication = vi.fn(async (applicationId: string, _body: unknown) => {
  if (rejectFailureId === applicationId) {
    throw new ApiError(40001, 'invalid body')
  }
  return { ...pendingApplication, applicationId, status: 'REJECTED' }
})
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
    rejectFailureId = null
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

  it('从通知带 ?application= 进来时直接打开那份申请', async () => {
    queueMode = 'one'
    render(
      <MemoryRouter initialEntries={['/admin/approvals?application=app-pending-1']}>
        <AdminApprovalsPage />
      </MemoryRouter>,
    )
    await waitFor(() =>
      expect(getAdminWhitelistApplication).toHaveBeenCalledWith('app-pending-1'),
    )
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

  it('批量驳回理由为空时拦住整批，不调用任何驳回接口', async () => {
    queueMode = 'two'
    render(<MemoryRouter><AdminApprovalsPage /></MemoryRouter>)

    await screen.findByText(/新人甲/)
    fireEvent.click(screen.getByLabelText('全选本页'))
    expect(await screen.findByText('已选 2 条')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '批量驳回' }))
    fireEvent.change(screen.getByLabelText('批量驳回理由'), { target: { value: '   ' } })
    fireEvent.click(screen.getByRole('button', { name: '确认批量驳回' }))

    expect(await screen.findByText('批量驳回必须填写理由。')).toBeTruthy()
    expect(rejectWhitelistApplication).not.toHaveBeenCalled()
  })

  it('批量执行中途失败时，失败那条仍留在队列里并写进汇总', async () => {
    queueMode = 'two'
    rejectFailureId = 'app-pending-2'
    render(<MemoryRouter><AdminApprovalsPage /></MemoryRouter>)

    await screen.findByText(/新人甲/)
    fireEvent.click(screen.getByLabelText('全选本页'))
    fireEvent.click(screen.getByRole('button', { name: '批量驳回' }))
    fireEvent.change(screen.getByLabelText('批量驳回理由'), {
      target: { value: '本批申请资料不完整，请补齐后重新提交。' },
    })
    fireEvent.click(screen.getByRole('button', { name: '确认批量驳回' }))

    expect(await screen.findByText(/成功 1 条，失败 1 条/)).toBeTruthy()
    // 逐条串行：先提交队列里等待更久的新人甲，再提交新人乙。
    expect(rejectWhitelistApplication.mock.calls.map((call) => call[0])).toEqual([
      'app-pending-1',
      'app-pending-2',
    ])

    await waitFor(() => {
      expect(screen.queryByLabelText('选择 新人甲')).toBeNull()
    })
    expect(screen.getByLabelText('选择 新人乙')).toBeTruthy()
  })
})
