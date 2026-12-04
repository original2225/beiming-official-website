/**
 * 话题下的帖子 —— 分页交给后端（GET /community/posts?page=&pageSize=），前端只翻页。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'

const h = vi.hoisted(() => ({ getPosts: vi.fn() }))
vi.mock('../../api/modules/community', () => ({ getPosts: h.getPosts }))

import { StationMenuProvider } from '../../components/context-menu/StationMenu'
import { TopicPostsPage } from './TopicPostsPage'

function renderPage(tag = '红石') {
  return render(
    <StationMenuProvider>
      {/* 真实路由里社区页面都包了 data-ctx-scope，站内右键菜单才接管 */}
      <div data-ctx-scope>
        <MemoryRouter initialEntries={[`/community/topics/${tag}`]}>
          <Routes>
            <Route path="/community/topics/:tag" element={<TopicPostsPage />} />
          </Routes>
        </MemoryRouter>
      </div>
    </StationMenuProvider>,
  )
}

const post = (id: string, title: string) => ({
  postId: id,
  title,
  summary: '摘要',
  createdAt: '2026-12-01T10:00:00+08:00',
  author: { displayNameSnapshot: '白玖' },
  commentCount: 2,
  likeCount: 5,
  tags: ['红石'],
})

beforeEach(() => {
  h.getPosts.mockReset()
  h.getPosts.mockResolvedValue({ items: [post('p-1', '红石电梯')], page: 1, pageSize: 20, total: 45 })
})

describe('话题下的帖子', () => {
  it('显示公开帖子总数与页码，请求带 tag 与分页参数', async () => {
    renderPage()
    expect(await screen.findByText('红石电梯')).toBeTruthy()
    expect(screen.getByText('共 45 篇公开帖子')).toBeTruthy()
    expect(screen.getByText('1 / 3')).toBeTruthy()
    expect(h.getPosts).toHaveBeenCalledWith({ tag: '红石', page: 1, pageSize: 20 })
  })

  it('下一页把 page 送到接口', async () => {
    renderPage()
    await screen.findByText('红石电梯')

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))
    await waitFor(() =>
      expect(h.getPosts).toHaveBeenLastCalledWith({ tag: '红石', page: 2, pageSize: 20 }),
    )
  })

  it('没有公开帖子时给空态，不显示分页', async () => {
    h.getPosts.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    renderPage()

    expect(await screen.findByText('这个话题下还没有公开的帖子')).toBeTruthy()
    expect(screen.queryByText('下一页')).toBeNull()
  })

  it('接口失败给错误态', async () => {
    h.getPosts.mockRejectedValue(new Error('boom'))
    renderPage()

    expect(await screen.findByText('帖子暂时取不到，请稍后再试。')).toBeTruthy()
    expect(screen.queryByText('这个话题下还没有公开的帖子')).toBeNull()
  })
})
