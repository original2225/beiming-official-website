/**
 * 板块帖子列表：空态必须给出「去发第一帖」入口，而不是只显示一行「暂无数据」。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const getPosts = vi.fn(async () => ({ items: [], page: 1, pageSize: 20, total: 0 }))
const getBoard = vi.fn(async () => ({
  boardId: 'board-1',
  name: '综合讨论',
  description: '默认公开社区板块',
  tags: ['公告'],
}))

vi.mock('../../api/modules/community', () => ({
  getPosts: (...args: unknown[]) => getPosts(...(args as [])),
  getBoard: (...args: unknown[]) => getBoard(...(args as [])),
}))

import { PostListPage } from './PostListPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/community/boards/board-1']}>
      <Routes>
        <Route path="/community/boards/:boardId" element={<PostListPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PostListPage 空态', () => {
  beforeEach(() => {
    getPosts.mockClear()
    getBoard.mockClear()
  })

  it('没有帖子时显示版块空态与发帖入口', async () => {
    renderPage()

    expect(await screen.findByText('这个版块还没有帖子')).toBeTruthy()
    expect(screen.getByText('去发第一帖')).toBeTruthy()
    expect(screen.getByText('版块内还没有公开的讨论。')).toBeTruthy()
  })

  it('按版块与最新排序请求帖子', async () => {
    renderPage()

    await screen.findByText('这个版块还没有帖子')
    expect(getPosts).toHaveBeenCalledWith(
      expect.objectContaining({ boardId: 'board-1', sort: 'createdAt_desc' }),
    )
  })
})
