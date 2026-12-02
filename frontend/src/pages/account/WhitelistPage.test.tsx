/**
 * 白名单页（2026-12-02 花蝉定）：
 *   - 服主 / 管理员：看到「待审核的申请」+「已通过的申请（含审批人、审批时间）」两段
 *   - 普通玩家：看到申请表单，不调管理员接口
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, within, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { ExamSessionView, WhitelistApplicationView } from '../../types/view-models'

interface FakePage {
  items: WhitelistApplicationView[]
  page: number
  pageSize: number
  total: number
}

interface FakeExamPage {
  items: ExamSessionView[]
  page: number
  pageSize: number
  total: number
}

const pendingPage: FakePage = {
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

const approvedPage: FakePage = {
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

const emptyPage: FakePage = { items: [], page: 1, pageSize: 20, total: 0 }

/** 普通玩家自己的一条已通过申请，用来验时间轴。 */
const myApprovedPage: FakePage = {
  items: [{
    applicationId: 'app-mine-1',
    status: 'APPROVED',
    createdAt: '2026-12-01T08:00:00Z',
    submittedAt: '2026-12-01T09:00:00Z',
    reviewedAt: '2026-12-01T12:00:00Z',
    approvedAt: '2026-12-01T12:00:00Z',
  }],
  page: 1, pageSize: 20, total: 1,
}

const getMyWhitelistApplications = vi.fn(async (): Promise<FakePage> => emptyPage)
const getMyExamSessions = vi.fn(async (): Promise<FakeExamPage> => ({ items: [], page: 1, pageSize: 20, total: 0 }))
const supplementWhitelist = vi.fn(async (_applicationId: string, _body: unknown) => ({}))
const createWhitelistApplication = vi.fn(async (_body: unknown) => ({ status: 'PENDING_REVIEW' }))
const getAdminWhitelistApplications = vi.fn(async (params?: Record<string, unknown>) =>
  params?.status === 'APPROVED'
    ? approvedPage
    : params?.status === 'PENDING_REVIEW'
      ? pendingPage
      : emptyPage)

vi.mock('../../api/modules/account', () => ({
  getMyWhitelistApplications: () => getMyWhitelistApplications(),
  getAdminWhitelistApplications: (params?: Record<string, unknown>) => getAdminWhitelistApplications(params),
  getMyExamSessions: () => getMyExamSessions(),
  createWhitelistApplication: (body: unknown) => createWhitelistApplication(body),
  supplementWhitelist: (applicationId: string, body: unknown) => supplementWhitelist(applicationId, body),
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

  it('普通玩家的申请进度按状态渲染「提交 → 审核 → 补材料 → 结果」四步', async () => {
    currentUser = { role: 'USER' }
    getMyWhitelistApplications.mockResolvedValueOnce(myApprovedPage)
    render(<MemoryRouter><WhitelistPage /></MemoryRouter>)

    expect(await screen.findByText('申请进度')).toBeTruthy()
    // 「提交申请」同时是表单按钮，断言必须限定在时间轴这个列表里。
    const timeline = screen.getByRole('list')
    expect(within(timeline).getByText('提交申请')).toBeTruthy()
    expect(within(timeline).getByText('审核中')).toBeTruthy()
    expect(within(timeline).getByText('补充材料')).toBeTruthy()
    expect(within(timeline).getByText('审核结果')).toBeTruthy()
    expect(within(timeline).getByText('审核完成')).toBeTruthy()
    // 没有补材料记录时该节点必须标成「未涉及」，不能凭空编一步。
    expect(within(timeline).getByText('未涉及')).toBeTruthy()
  })

  it('提交申请时带上最近一次已通过的考核 sessionId', async () => {
    currentUser = { role: 'USER' }
    getMyExamSessions.mockResolvedValueOnce({
      items: [{
        sessionId: 'sess-passed-1',
        status: 'AUTO_PASSED',
        result: 'PASSED',
        createdAt: '2026-12-01T10:00:00Z',
      }],
      page: 1,
      pageSize: 20,
      total: 1,
    })
    render(<MemoryRouter><WhitelistPage /></MemoryRouter>)

    expect(await screen.findByText('服规考核已通过，可以提交申请。')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '提交申请' }))

    await waitFor(() => expect(createWhitelistApplication).toHaveBeenCalled())
    const body = createWhitelistApplication.mock.calls[0][0] as Record<string, unknown>
    expect(body.examSessionId).toBe('sess-passed-1')
  })
})
