/**
 * 社区首页（板块列表）测试：
 *   - 加载完渲染板块卡片，展示帖子数
 *   - 搜索提交后带 keyword 重新请求
 *   - 搜索无结果 → 空态「没有匹配的板块」+「清除搜索」按钮能清空
 *   - 排序按钮 aria-pressed 跟随当前选中，点击带新 sort 请求
 *   - HELPER 显示「管理台」，ADMIN 显示「新建板块」
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getBoards = vi.fn(async (_params?: { keyword?: string; sort?: string }) => [
  {
    boardId: 'board-1',
    name: '格雷科技',
    description: '科技向模组讨论',
    postCount: 12,
    lastPostAt: '2026-12-01T10:00:00Z',
    latestPostTitle: '哈子叙利亚',
  },
])

vi.mock('../../api/modules/community', () => ({
  getBoards: (params?: { keyword?: string; sort?: string }) => getBoards(params),
}))

let roles: string[] = []
vi.mock('../../hooks/usePermissions', () => ({
  usePermissions: () => ({ hasRole: (r: string) => roles.includes(r) }),
}))

import { BoardListPage } from './BoardListPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <BoardListPage />
    </MemoryRouter>,
  )
}

describe('BoardListPage 社区首页', () => {
  beforeEach(() => {
    cleanup()
    roles = []
    getBoards.mockClear()
    getBoards.mockImplementation(async () => [
      {
        boardId: 'board-1',
        name: '格雷科技',
        description: '科技向模组讨论',
        postCount: 12,
        lastPostAt: '2026-12-01T10:00:00Z',
        latestPostTitle: '哈子叙利亚',
      },
    ])
  })

  it('加载后渲染板块卡片与帖子数', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    expect(screen.getByText('帖子 12')).toBeInTheDocument()
    expect(screen.getByText('哈子叙利亚')).toBeInTheDocument()
  })

  it('搜索提交后带 keyword 重新请求', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    fireEvent.change(screen.getByPlaceholderText('搜索板块名称'), { target: { value: '格雷' } })
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }))
    await waitFor(() =>
      expect(getBoards.mock.calls.some((c) => c[0]?.keyword === '格雷')).toBe(true),
    )
  })

  it('搜索无结果显示空态，清除搜索能恢复', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    getBoards.mockImplementation(async (params) => (params?.keyword ? [] : [
      { boardId: 'board-1', name: '格雷科技', description: '科技向模组讨论', postCount: 12, lastPostAt: '2026-12-01T10:00:00Z', latestPostTitle: '哈子叙利亚' },
    ]))
    fireEvent.change(screen.getByPlaceholderText('搜索板块名称'), { target: { value: '不存在' } })
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }))
    await waitFor(() => expect(screen.getByText('没有匹配的板块')).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '清除搜索' }))
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
  })

  it('排序按钮 aria-pressed 跟随选中', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    const recent = screen.getByRole('button', { name: '最近活跃' })
    expect(recent).toHaveAttribute('aria-pressed', 'false')
    fireEvent.click(recent)
    await waitFor(() => expect(recent).toHaveAttribute('aria-pressed', 'true'))
    expect(getBoards.mock.calls.some((c) => c[0]?.sort === 'lastPostAt_desc')).toBe(true)
  })

  it('HELPER 显示管理台，ADMIN 显示新建板块', async () => {
    roles = ['HELPER', 'ADMIN']
    renderPage()
    await waitFor(() => expect(screen.getByText('格雷科技')).toBeInTheDocument())
    expect(screen.getByText('管理台')).toBeInTheDocument()
    expect(screen.getByText('新建板块')).toBeInTheDocument()
  })
})
