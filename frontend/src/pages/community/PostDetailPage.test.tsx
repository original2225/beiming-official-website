/**
 * 帖子详情：未登录时回复框必须换成登录入口，
 * 不能让访客看到一个点了就报 401 的输入框。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'

const getPost = vi.fn(async () => ({
  postId: 'post-1',
  boardId: 'board-1',
  title: '第一次进服的注意事项',
  body: '欢迎来到北冥。',
  type: 'DISCUSSION',
  tags: [],
  author: {
    userId: 'user-1',
    memberId: 'member-1',
    displayNameSnapshot: '白玖',
    memberGroupSnapshot: 'staff',
  },
  commentCount: 0,
  likeCount: 3,
  viewCount: 10,
  createdAt: '2026-12-01T10:00:00Z',
}))
const getComments = vi.fn(async () => ({ items: [], page: 1, pageSize: 100, total: 0 }))
const createComment = vi.fn(async () => ({ commentId: 'comment-1' }))
const likePost = vi.fn(async () => ({ likeCount: 4 }))
const unlikePost = vi.fn(async () => ({ likeCount: 3 }))
const reportPost = vi.fn(async () => ({ reportId: 'report-1' }))

vi.mock('../../api/modules/community', () => ({
  getPost: (...args: unknown[]) => getPost(...(args as [])),
  getComments: (...args: unknown[]) => getComments(...(args as [])),
  createComment: (...args: unknown[]) => createComment(...(args as [])),
  likePost: (...args: unknown[]) => likePost(...(args as [])),
  unlikePost: (...args: unknown[]) => unlikePost(...(args as [])),
  reportPost: (...args: unknown[]) => reportPost(...(args as [])),
}))

import { useAuthStore } from '../../store/authStore'
import { PostDetailPage } from './PostDetailPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/community/posts/post-1']}>
      <Routes>
        <Route path="/community/posts/:postId" element={<PostDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('PostDetailPage 未登录', () => {
  beforeEach(() => {
    getPost.mockClear()
    getComments.mockClear()
    useAuthStore.setState({ token: null, user: null, isAuthenticated: false })
  })

  it('显示「登录后参与讨论」，不渲染回复输入框', async () => {
    renderPage()

    expect(await screen.findByText('登录后参与讨论')).toBeTruthy()
    expect(screen.queryByPlaceholderText('写下你的回复')).toBeNull()
    expect(screen.queryByLabelText('回复内容')).toBeNull()
    expect(screen.getByRole('link', { name: '去登录' })).toBeTruthy()
  })

  it('展示作者对外 ID 与身份标记', async () => {
    renderPage()

    // 作者卡与 1 楼楼头都会显示作者名，这里以后者之外的稳定字段为主断言
    expect(await screen.findByText('ID member-1')).toBeTruthy()
    expect(screen.getAllByText('白玖').length).toBeGreaterThan(0)
    expect(screen.getByText('站务')).toBeTruthy()
  })
})

describe('PostDetailPage 举报入口', () => {
  beforeEach(() => {
    getPost.mockClear()
    getComments.mockClear()
    useAuthStore.setState({
      token: 'tok-test',
      user: { id: 'user-9', username: 'tester', displayName: '测试' } as never,
      isAuthenticated: true,
    })
  })

  it('从列表页右键举报带 ?report=1 进来，举报面板直接展开', async () => {
    render(
      <MemoryRouter initialEntries={['/community/posts/post-1?report=1']}>
        <Routes>
          <Route path="/community/posts/:postId" element={<PostDetailPage />} />
        </Routes>
      </MemoryRouter>,
    )

    expect(await screen.findByText('举报本帖')).toBeTruthy()
  })
})
