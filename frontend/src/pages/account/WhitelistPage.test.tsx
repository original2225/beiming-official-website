/**
 * 白名单页（2026-12-02 花蝉定）：
 *   - 服主 / 管理员：看到「待审核的申请」+「已通过的申请（含审批人、审批时间）」两段
 *   - 普通玩家：看到申请表单，不调管理员接口
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const pendingPage = {
  items: [{
    applicationId: 'app-1',
    displayNameSnapshot: '新人甲',
    minecraftBindingSnapshot: { minecraftId: 'NewbieA' },
    status: 'PENDING_REVIEW',
    submittedAt: '2026-12-02T09:00:00Z',
    createdAt: '2026-12-02T08:00:00Z',
  }],
  page: 1, pageSize: 20, total: 1,
}

const approvedPage = {
  items: [{
    applicationId: 'app-2',
    displayNameSnapshot: '老玩家乙',
    status: 'APPROVED',
    submittedAt: '2026-12-01T09:00:00Z',
    reviewedAt: '2026-12-01T12:00:00Z',
    approvedAt: '2026-12-01T12:00:00Z',
    reviewerDisplayNameSnapshot: '白玖',
    createdAt: '2026-12-01T08:00:00Z',
  }],
  page: 1, pageSize: 20, total: 1,
}

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 }

const getMyWhitelistApplications = vi.fn(async () => emptyPage)
const getAdminWhitelistApplications = vi.fn(async (params?: Record<string, unknown>) =>
  params?.status === 'APPROVED' ? approvedPage : pendingPage)

vi.mock('../../api/modules/account', () => ({
  getMyWhitelistApplications: () => getMyWhitelistApplications(),
  getAdminWhitelistApplications: (params?: Record<string, unknown>) => getAdminWhitelistApplications(params),
  createWhitelistApplication: vi.fn(async () => ({ status: 'PENDING_REVIEW' })),
}))

let currentUser: { role: string } | null = { role: 'USER' }
vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({ user: currentUser }),
}))

import { WhitelistPage } from './WhitelistPage'

describe('WhitelistPage 双视图', () => {
  beforeEach(() => {
    cleanup()
    getMyWhitelistApplications.mockClear()
    getAdminWhitelistApplications.mockClear()
  })

  it('普通玩家只看到申请表单，不调管理员接口', async () => {
    currentUser = { role: 'USER' }
    render(<MemoryRouter><WhitelistPage /></MemoryRouter>)
    expect(await screen.findByText('新建申请')).toBeTruthy()
    expect(screen.queryByText(/待审核的申请/)).toBeNull()
    expect(getAdminWhitelistApplications).not.toHaveBeenCalled()
  })

  it('管理员看到待审与已通过两段，已通过那段带审批人', async () => {
    currentUser = { role: 'OWNER' }
    render(<MemoryRouter><WhitelistPage /></MemoryRouter>)
    expect(await screen.findByText(/待审核的申请/)).toBeTruthy()
    expect(await screen.findByText(/已通过的申请/)).toBeTruthy()
    expect(await screen.findByText(/老玩家乙/)).toBeTruthy()
    expect(screen.getByText(/审批人 白玖/)).toBeTruthy()
    expect(getAdminWhitelistApplications).toHaveBeenCalled()
  })
})
