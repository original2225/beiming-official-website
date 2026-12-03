/**
 * 社区举报处理台 — 队列、空态、忽略理由与状态冲突文案。
 *
 * 这里盯的三件事都是「后端不会替页面兜住」的：
 * 1. 列表里的帖子标题要另外调 admin post 接口，举报视图本身没有标题；
 * 2. 忽略（dismiss）在后端要求 resolution 非空，前端不拦就会稳定 400；
 * 3. 举报状态只允许 OPEN / UNDER_REVIEW 上的动作，别人先处理了就是 409/49014，
 *    必须显示「已经被别人处理了」，不能露出英文原文。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '../../types/api'

/**
 * vi.mock 的工厂会被提升到文件顶部，工厂里引用普通 const 会直接 TDZ
 * （报错是「Cannot access 'getAdminReports' before initialization」）。
 * 所以夹具和 mock 必须一起放进 vi.hoisted。
 */
const h = vi.hoisted(() => {
  const reports = [
    {
      reportId: 'report-1',
      targetType: 'POST',
      targetId: 'post-1',
      reasonType: 'HARASSMENT',
      description: '在帖子回复里持续人身攻击。',
      evidenceLinks: [],
      status: 'OPEN',
      reporter: { userId: 'user-9', displayNameSnapshot: '白玖' },
      assigneeUserId: null,
      resolution: null,
      createdAt: '2026-12-01T02:00:00Z',
      updatedAt: '2026-12-01T02:00:00Z',
      resolvedAt: null,
    },
    {
      reportId: 'report-2',
      targetType: 'POST',
      targetId: 'post-2',
      reasonType: 'SPAM',
      description: '重复发布广告。',
      evidenceLinks: [],
      status: 'RESOLVED',
      reporter: { userId: 'user-8', displayNameSnapshot: '橙子' },
      assigneeUserId: 'user-admin-1',
      resolution: '处置：仅警告。已联系作者删除广告。',
      createdAt: '2026-11-30T08:00:00Z',
      updatedAt: '2026-12-01T09:00:00Z',
      resolvedAt: '2026-12-01T09:00:00Z',
    },
  ]

  return {
    reports,
    getAdminReports: vi.fn(async () => ({ items: reports, page: 1, pageSize: 100, total: reports.length })),
    getAdminReport: vi.fn(async (reportId: string) =>
      reports.find((report) => report.reportId === reportId) ?? reports[0],
    ),
    getAdminPost: vi.fn(async (postId: string) => ({
      postId,
      title: postId === 'post-1' ? '关于服务器规则的一点想法' : '周末活动招募',
      summary: '这里是一段帖子正文摘要。',
      status: 'APPROVED',
      author: { userId: 'user-1', displayNameSnapshot: '橙子' },
      createdAt: '2026-11-29T10:00:00Z',
    })),
    assignCommunityReport: vi.fn(async () => ({ ...reports[0], status: 'UNDER_REVIEW', assigneeUserId: 'user-admin-1' })),
    dismissCommunityReport: vi.fn(async () => ({ ...reports[0], status: 'DISMISSED', resolution: '举报内容未违规。' })),
    resolveCommunityReport: vi.fn(async () => ({ ...reports[0], status: 'RESOLVED', resolution: '处置：仅警告。' })),
    offlinePost: vi.fn(async () => ({})),
    offlineComment: vi.fn(async () => ({})),
  }
})

const {
  getAdminReports,
  dismissCommunityReport,
  offlinePost,
  resolveCommunityReport,
} = h

vi.mock('../../api/modules/admin', () => ({
  getAdminReports: h.getAdminReports,
  getAdminReport: h.getAdminReport,
  getAdminPost: h.getAdminPost,
  assignCommunityReport: h.assignCommunityReport,
  dismissCommunityReport: h.dismissCommunityReport,
  resolveCommunityReport: h.resolveCommunityReport,
  offlinePost: h.offlinePost,
  offlineComment: h.offlineComment,
}))

import { AdminReportsPage } from './AdminReportsPage'
import { useAuthStore } from '../../store/authStore'

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminReportsPage />
    </MemoryRouter>,
  )

const waitList = async () => {
  await waitFor(() => {
    expect(screen.getByText('关于服务器规则的一点想法')).toBeTruthy()
  }, { timeout: 5000 })
}

describe('举报处理台', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      token: 'test-token',
      isAuthenticated: true,
      user: {
        userId: 'user-admin-1',
        username: 'admin',
        role: 'ADMIN',
        permissions: [],
      },
    })
  })

  afterEach(() => cleanup())

  it('渲染举报队列：帖子标题、作者、举报人与状态徽标', async () => {
    renderPage()
    await waitList()
    expect(screen.getByText('周末活动招募')).toBeTruthy()
    const body = document.body.textContent ?? ''
    expect(body).toContain('骚扰攻击')
    expect(body).toContain('垃圾信息')
    expect(body).toContain('举报人 白玖')
    expect(body).toContain('作者 橙子')
    expect(body).toContain('待处理')
    expect(body).toContain('已处理')
  })

  it('没有举报时显示空态', async () => {
    getAdminReports.mockResolvedValueOnce({ items: [], page: 1, pageSize: 100, total: 0 })
    renderPage()
    await waitFor(() => {
      expect(screen.getByText('没有待处理的举报')).toBeTruthy()
    }, { timeout: 5000 })
  })

  it('忽略必须填写理由，空理由不发请求', async () => {
    renderPage()
    await waitList()
    fireEvent.click(screen.getByRole('button', { name: /关于服务器规则的一点想法/ }))
    await waitFor(() => {
      expect(screen.getByText('举报说明')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: '忽略' }))
    fireEvent.click(screen.getByRole('button', { name: '确认忽略' }))

    await waitFor(() => {
      expect(screen.getByText('忽略举报必须填写理由。')).toBeTruthy()
    })
    expect(dismissCommunityReport).not.toHaveBeenCalled()
  })

  it('状态冲突 409/49014 翻成「已经被别人处理了」', async () => {
    dismissCommunityReport.mockRejectedValueOnce(new ApiError(49014, 'report state denied'))
    renderPage()
    await waitList()
    fireEvent.click(screen.getByRole('button', { name: /关于服务器规则的一点想法/ }))
    await waitFor(() => {
      expect(screen.getByText('举报说明')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: '忽略' }))
    fireEvent.change(screen.getByLabelText('忽略理由'), { target: { value: '举报内容未违规。' } })
    fireEvent.click(screen.getByRole('button', { name: '确认忽略' }))

    await waitFor(() => {
      expect(document.body.textContent).toContain('这条举报已经被别人处理了')
    })
    expect(document.body.textContent).not.toContain('report state denied')
  })

  it('隐藏帖子：缺少对作者可见的理由时不发请求，填齐后先下线再结案', async () => {
    renderPage()
    await waitList()
    fireEvent.click(screen.getByRole('button', { name: /关于服务器规则的一点想法/ }))
    await waitFor(() => {
      expect(screen.getByText('举报说明')).toBeTruthy()
    })

    fireEvent.click(screen.getByRole('button', { name: '处理完成' }))
    fireEvent.click(screen.getByLabelText('隐藏帖子'))
    fireEvent.change(screen.getByLabelText('处理说明'), { target: { value: '内容违反社区规则第 3 条。' } })
    fireEvent.click(screen.getByRole('button', { name: '确认处理完成' }))

    await waitFor(() => {
      expect(screen.getByText('隐藏内容时必须填写对作者可见的理由。')).toBeTruthy()
    })
    expect(offlinePost).not.toHaveBeenCalled()
    expect(resolveCommunityReport).not.toHaveBeenCalled()

    fireEvent.change(screen.getByLabelText(/对作者可见的理由/), { target: { value: '该内容违反社区规则，已隐藏。' } })
    fireEvent.click(screen.getByRole('button', { name: '确认处理完成' }))

    await waitFor(() => {
      expect(offlinePost).toHaveBeenCalledWith('post-1', expect.objectContaining({
        publicReason: '该内容违反社区规则，已隐藏。',
      }))
      expect(resolveCommunityReport).toHaveBeenCalled()
    })
  })
})
