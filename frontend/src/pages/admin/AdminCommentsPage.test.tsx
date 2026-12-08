/**
 * 评论审核台（AdminCommentsPage）测试：
 *   - 列表渲染：正文 / 作者 / 状态 / 「共 N 条」，首屏请求带默认 status=PENDING_REVIEW
 *   - 空态：「没有待确认的评论」；切「全部」后重新请求且不带 status
 *   - 通过：填了处理说明才发请求，body 带 reason / reviewComment / idempotencyKey
 *   - 没填处理说明：本地拦截，不发任何审核请求
 *   - 审核动作失败只走顶部提示，列表不被清空（与列表加载失败分开）
 *   - 已通过的评论可以下线：offlineComment 带 reason + publicReason
 *   - 分页：total > 20 时翻到第 2 页会按 page=2 重新请求
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '../../types/api'

const h = vi.hoisted(() => ({
  getAdminComments: vi.fn(),
  approveComment: vi.fn(),
  rejectComment: vi.fn(),
  offlineComment: vi.fn(),
}))

vi.mock('../../api/modules/admin', () => ({
  getAdminComments: (params?: Record<string, string | number | boolean | undefined>) =>
    h.getAdminComments(params),
  approveComment: (commentId: string, body: unknown) => h.approveComment(commentId, body),
  rejectComment: (commentId: string, body: unknown) => h.rejectComment(commentId, body),
  offlineComment: (commentId: string, body?: unknown) => h.offlineComment(commentId, body),
}))

import { AdminCommentsPage } from './AdminCommentsPage'

const REASON_PLACEHOLDER = '例如：含外部联系方式，按社区规范驳回'

function pendingRow(overrides: Record<string, unknown> = {}) {
  return {
    commentId: 'c-1',
    body: '加我微信 abc123，进群一起玩',
    status: 'PENDING_REVIEW',
    createdAt: '2026-12-05T10:00:00+08:00',
    author: { userId: 'u-1', displayName: '路人甲' },
    ...overrides,
  }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminCommentsPage />
    </MemoryRouter>,
  )
}

describe('AdminCommentsPage 评论审核', () => {
  beforeEach(() => {
    cleanup()
    h.getAdminComments.mockClear()
    h.approveComment.mockClear()
    h.rejectComment.mockClear()
    h.offlineComment.mockClear()
    // 默认空队列；各用例按需覆盖
    h.getAdminComments.mockImplementation(async () => ({ items: [], total: 0 }))
    h.approveComment.mockImplementation(async () => ({ ok: true }))
    h.rejectComment.mockImplementation(async () => ({ ok: true }))
    h.offlineComment.mockImplementation(async () => ({ ok: true }))
  })

  it('渲染待确认评论：正文、作者、状态与总数，首屏按待确认筛选', async () => {
    h.getAdminComments.mockImplementation(async () => ({
      items: [
        pendingRow(),
        pendingRow({
          commentId: 'c-2',
          body: '免费领皮肤，私信我',
          author: { userId: 'u-2', displayName: '刷屏号' },
        }),
      ],
      total: 2,
    }))
    renderPage()

    await waitFor(() => expect(screen.getByText('加我微信 abc123，进群一起玩')).toBeInTheDocument())
    expect(screen.getByText('免费领皮肤，私信我')).toBeInTheDocument()
    expect(screen.getByText('路人甲')).toBeInTheDocument()
    expect(screen.getByText('刷屏号')).toBeInTheDocument()
    expect(screen.getByText('共 2 条')).toBeInTheDocument()
    expect(h.getAdminComments).toHaveBeenCalledWith({
      page: 1,
      pageSize: 20,
      status: 'PENDING_REVIEW',
    })
  })

  it('队列为空时给空态；切「全部」后重查且不带 status', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('没有待确认的评论')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '全部' }))
    await waitFor(() => expect(screen.getByText('没有评论')).toBeInTheDocument())
    expect(h.getAdminComments).toHaveBeenLastCalledWith({ page: 1, pageSize: 20 })
  })

  it('填了处理说明后「通过」调 approveComment，请求体带审计字段', async () => {
    h.getAdminComments.mockImplementation(async () => ({ items: [pendingRow()], total: 1 }))
    renderPage()
    await waitFor(() => expect(screen.getByText('加我微信 abc123，进群一起玩')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理' }))
    fireEvent.change(screen.getByPlaceholderText(REASON_PLACEHOLDER), {
      target: { value: '  含外部联系方式  ' },
    })
    fireEvent.click(screen.getByRole('button', { name: '通过' }))

    await waitFor(() => expect(h.approveComment).toHaveBeenCalledTimes(1))
    const [commentId, body] = h.approveComment.mock.calls[0] as [string, Record<string, unknown>]
    expect(commentId).toBe('c-1')
    expect(body.reason).toBe('含外部联系方式') // trim 后下发
    expect(body.reviewComment).toBe('含外部联系方式')
    expect(String(body.idempotencyKey)).toMatch(/^approve-c-1-/)
    await waitFor(() =>
      expect(screen.getByText('已通过，评论对所有人可见。')).toBeInTheDocument(),
    )
  })

  it('没填处理说明时本地拦截，不发审核请求', async () => {
    h.getAdminComments.mockImplementation(async () => ({ items: [pendingRow()], total: 1 }))
    renderPage()
    await waitFor(() => expect(screen.getByText('加我微信 abc123，进群一起玩')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理' }))
    fireEvent.click(screen.getByRole('button', { name: '驳回' }))

    await waitFor(() =>
      expect(screen.getByText('请先填写处理说明，它会进审计。')).toBeInTheDocument(),
    )
    expect(h.rejectComment).not.toHaveBeenCalled()
    expect(h.approveComment).not.toHaveBeenCalled()
  })

  it('审核动作失败只显示顶部提示，列表仍保留，不换成错误页', async () => {
    h.getAdminComments.mockImplementation(async () => ({ items: [pendingRow()], total: 1 }))
    h.rejectComment.mockImplementation(async () => {
      throw new ApiError(40001, 'bad reason')
    })
    renderPage()
    await waitFor(() => expect(screen.getByText('加我微信 abc123，进群一起玩')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理' }))
    fireEvent.change(screen.getByPlaceholderText(REASON_PLACEHOLDER), {
      target: { value: '广告招揽' },
    })
    fireEvent.click(screen.getByRole('button', { name: '驳回' }))

    await waitFor(() =>
      expect(screen.getByText('填写内容不符合要求，请检查后重试')).toBeInTheDocument(),
    )
    expect(h.getAdminComments).toHaveBeenCalledTimes(1) // 动作失败不触发列表重载
    expect(screen.getByText('加我微信 abc123，进群一起玩')).toBeInTheDocument()
    expect(screen.queryByText('没有待确认的评论')).toBeNull()
  })

  it('已通过的评论可以下线，offlineComment 带 reason 与 publicReason', async () => {
    h.getAdminComments.mockImplementation(async () => ({
      items: [pendingRow({ commentId: 'c-9', status: 'APPROVED', body: '已公开的评论' })],
      total: 1,
    }))
    renderPage()
    await waitFor(() => expect(screen.getByText('已公开的评论')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理' }))
    fireEvent.change(screen.getByPlaceholderText(REASON_PLACEHOLDER), {
      target: { value: '含联系方式，先下线' },
    })
    fireEvent.click(screen.getByRole('button', { name: '下线' }))

    await waitFor(() => expect(h.offlineComment).toHaveBeenCalledTimes(1))
    const [commentId, body] = h.offlineComment.mock.calls[0] as [string, Record<string, unknown>]
    expect(commentId).toBe('c-9')
    expect(body.reason).toBe('含联系方式，先下线')
    expect(body.publicReason).toBe('含联系方式，先下线')
    await waitFor(() => expect(screen.getByText('已下线。')).toBeInTheDocument())
  })

  it('总数超过一页时翻到第 2 页会按 page=2 重新请求', async () => {
    h.getAdminComments.mockImplementation(
      async (params?: Record<string, string | number | boolean | undefined>) => {
        const page = Number(params?.page ?? 1)
        return {
          items: [pendingRow({ commentId: `c-page-${page}`, body: `第 ${page} 页的评论` })],
          total: 45,
        }
      },
    )
    renderPage()
    await waitFor(() => expect(screen.getByText('第 1 页的评论')).toBeInTheDocument())
    expect(screen.getByText('1 / 3')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))

    await waitFor(() => expect(screen.getByText('第 2 页的评论')).toBeInTheDocument())
    expect(h.getAdminComments).toHaveBeenLastCalledWith({
      page: 2,
      pageSize: 20,
      status: 'PENDING_REVIEW',
    })
    expect(screen.getByText('2 / 3')).toBeInTheDocument()
  })
})
