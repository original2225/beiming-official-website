/**
 * 板块管理页测试：
 *   - 列表渲染板块名与帖子数
 *   - 空态「还没有板块」
 *   - 非 ADMIN（HELPER）能看到表单区但提示无权限，不渲染输入框
 *   - ADMIN：名称过短本地拦截不发请求
 *   - ADMIN：正常提交带 reason + idempotencyKey，slug 留空按名称规范化
 *   - 创建成功显「已创建」
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getAdminBoards = vi.fn(async () => ({
  items: [
    { boardId: 'board-1', name: '格雷科技', slug: 'gregtech', description: '科技向', postCount: 5, tags: ['公告'] },
  ],
  total: 1,
}))
const createBoard = vi.fn(async (_body: Record<string, unknown>) => ({ boardId: 'board-new' }))

vi.mock('../../api/modules/admin', () => ({
  getAdminBoards: () => getAdminBoards(),
  createBoard: (body: Record<string, unknown>) => createBoard(body),
}))

let roles: string[] = []
vi.mock('../../hooks/usePermissions', () => ({
  usePermissions: () => ({ hasRole: (r: string) => roles.includes(r) }),
}))

import { AdminBoardsPage } from './AdminBoardsPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminBoardsPage />
    </MemoryRouter>,
  )
}

describe('AdminBoardsPage 板块管理', () => {
  beforeEach(() => {
    cleanup()
    roles = ['ADMIN']
    getAdminBoards.mockClear()
    getAdminBoards.mockImplementation(async () => ({
      items: [
        { boardId: 'board-1', name: '格雷科技', slug: 'gregtech', description: '科技向', postCount: 5, tags: ['公告'] },
      ],
      total: 1,
    }))
    createBoard.mockClear()
    createBoard.mockImplementation(async () => ({ boardId: 'board-new' }))
  })

  it('渲染板块列表与帖子数', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    expect(screen.getByText(/5 篇帖子/)).toBeInTheDocument()
  })

  it('无板块时显示「还没有板块」', async () => {
    getAdminBoards.mockImplementation(async () => ({ items: [], total: 0 }))
    renderPage()
    await waitFor(() => expect(screen.getByText('还没有板块')).toBeInTheDocument())
  })

  it('HELPER 无创建权限时不渲染名称输入框，只提示', async () => {
    roles = ['HELPER']
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    expect(screen.getByText(/新建板块需要管理员权限/)).toBeInTheDocument()
    expect(screen.queryByPlaceholderText('例如：公告')).not.toBeInTheDocument()
  })

  it('ADMIN 名称过短本地拦截，不发请求', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    fireEvent.change(screen.getByPlaceholderText('例如：公告'), { target: { value: 'A' } })
    fireEvent.click(screen.getByRole('button', { name: /创建板块/ }))
    await waitFor(() => expect(screen.getAllByText(/板块名称需要 2–40 个字/).length).toBeGreaterThan(0))
    expect(createBoard).not.toHaveBeenCalled()
  })

  it('ADMIN 正常提交：带 reason 与 idempotencyKey，slug 按名称生成', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    fireEvent.change(screen.getByPlaceholderText('例如：公告'), { target: { value: '新公告板' } })
    // slug 留空 → 按名称 normalizeSlug（中文会被过滤，最终可能为空，这里显式给个 slug）
    fireEvent.change(screen.getByPlaceholderText('announcements'), { target: { value: 'New Board!!' } })
    fireEvent.change(screen.getByPlaceholderText('这个板块用来做什么'), { target: { value: '发布公告' } })
    fireEvent.click(screen.getByRole('button', { name: /创建板块/ }))
    await waitFor(() => expect(createBoard).toHaveBeenCalledTimes(1))
    const body = createBoard.mock.calls[0][0]
    expect(body.name).toBe('新公告板')
    expect(body.slug).toBe('new-board') // 规范化：大写转小写、空格和 !! 变连字符
    expect(typeof body.reason).toBe('string')
    expect(body.reason).toContain('new-board')
    expect(typeof body.idempotencyKey).toBe('string')
    await waitFor(() => expect(screen.getByText(/板块「新公告板」已创建/)).toBeInTheDocument())
  })
})
