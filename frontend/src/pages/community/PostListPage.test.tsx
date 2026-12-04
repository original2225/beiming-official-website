/**
 * 板块帖子列表：空态必须给出「去发第一帖」入口，而不是只显示一行「暂无数据」。
 * 另外覆盖行右键菜单：点赞 / 收藏 / 举报。
 *
 * 菜单由 StationMenu 统一渲染、挂在 body 上（portal），断言一律用 screen 查，
 * 不能在列表容器里找。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const authState = vi.hoisted(() => ({ authenticated: true }))

const getPosts = vi.fn()
const getBoard = vi.fn(async () => ({
  boardId: 'board-1',
  name: '综合讨论',
  description: '默认公开社区板块',
  tags: ['公告'],
}))
const likePost = vi.fn(async () => ({ likeCount: 8 }))
const unlikePost = vi.fn(async () => ({ likeCount: 6 }))
const favoritePost = vi.fn(async () => ({ favoritedByMe: true }))
const unfavoritePost = vi.fn(async () => ({ favoritedByMe: false }))

vi.mock('../../api/modules/community', () => ({
  getPosts: (...args: unknown[]) => getPosts(...(args as [])),
  getBoard: (...args: unknown[]) => getBoard(...(args as [])),
  likePost: (...args: unknown[]) => likePost(...(args as [])),
  unlikePost: (...args: unknown[]) => unlikePost(...(args as [])),
  favoritePost: (...args: unknown[]) => favoritePost(...(args as [])),
  unfavoritePost: (...args: unknown[]) => unfavoritePost(...(args as [])),
}))

vi.mock('../../hooks/useAuth', () => ({
  useAuth: () => ({ isAuthenticated: authState.authenticated }),
}))

import { StationMenuProvider } from '../../components/context-menu/StationMenu'
import { PostListPage } from './PostListPage'

const samplePost = {
  postId: 'post-1',
  boardId: 'board-1',
  title: '红石机器交流',
  type: 'DISCUSSION',
  status: 'APPROVED',
  tags: [],
  authorName: '花蝉',
  commentCount: 3,
  likeCount: 7,
  viewCount: 20,
  createdAt: '2026-12-04T00:00:00Z',
}

function renderPage() {
  return render(
    <StationMenuProvider>
      {/* 真实路由里社区六个页面外面都包了 data-ctx-scope，右键才归站内菜单管；测试同样要包 */}
      <div data-ctx-scope>
        <MemoryRouter initialEntries={['/community/boards/board-1']}>
          <Routes>
            <Route path="/community/boards/:boardId" element={<PostListPage />} />
            <Route path="/community/posts/:postId" element={<div>详情页</div>} />
          </Routes>
        </MemoryRouter>
      </div>
    </StationMenuProvider>,
  )
}

/** 右键标题即可：closest('[data-post-id]') 会往上找到整行 */
async function openRowMenu() {
  const title = await screen.findByText('红石机器交流')
  fireEvent.contextMenu(title)
}

describe('PostListPage 空态', () => {
  beforeEach(() => {
    authState.authenticated = true
    getPosts.mockClear()
    getBoard.mockClear()
    getPosts.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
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

describe('PostListPage 右键菜单', () => {
  beforeEach(() => {
    authState.authenticated = true
    getPosts.mockClear()
    getBoard.mockClear()
    likePost.mockClear()
    unlikePost.mockClear()
    favoritePost.mockClear()
    unfavoritePost.mockClear()
    getPosts.mockResolvedValue({ items: [samplePost], page: 1, pageSize: 20, total: 1 })
  })

  it('右键帖子行给出点赞、收藏、举报', async () => {
    renderPage()
    await openRowMenu()

    expect(await screen.findByText('点赞')).toBeTruthy()
    expect(screen.getByText('收藏')).toBeTruthy()
    expect(screen.getByText('举报')).toBeTruthy()
  })

  it('点赞走真实接口，并按返回值更新计数', async () => {
    renderPage()
    await openRowMenu()

    fireEvent.click(await screen.findByText('点赞'))

    await waitFor(() => expect(likePost).toHaveBeenCalledWith('post-1'))
    expect(await screen.findByText('已点赞')).toBeTruthy()
    // 接口回 8，列表上的数字跟着变
    expect(await screen.findByText('8')).toBeTruthy()
  })

  it('未登录时菜单项禁用并说明原因', async () => {
    authState.authenticated = false
    renderPage()
    await openRowMenu()

    const likeItem = await screen.findByText('点赞')
    expect(likeItem.closest('button')?.disabled).toBe(true)
    expect(screen.getAllByText('登录后才能点赞').length).toBeGreaterThan(0)
  })

  it('收藏走真实接口，行内出现已收藏', async () => {
    renderPage()
    await openRowMenu()

    fireEvent.click(await screen.findByText('收藏'))

    await waitFor(() => expect(favoritePost).toHaveBeenCalledWith('post-1'))
    // 提示条和帖子行内都会出现「已收藏」，两处都算数
    expect(screen.getAllByText('已收藏').length).toBeGreaterThanOrEqual(2)
  })
})
