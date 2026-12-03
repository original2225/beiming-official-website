/**
 * 全站搜索页测试 —— 锁三件事：
 * 1. 没有 q 时不发请求，显示未输入态；
 * 2. 有 q 时两个接口都按 keyword 调、结果分别渲染；
 * 3. 内容接口 500 时帖子区照常渲染（两路失败互不影响）。
 * 另外补一条：输入后回车是改地址，不是把关键词存进组件 state。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

/**
 * vi.hoisted：vi.mock 被提升到文件顶部，工厂里直接引用顶层 const 会 TDZ。
 * 返回类型标 Promise<unknown>，否则 mockResolvedValue 会被收窄成具体形状（TS2345）。
 */
const h = vi.hoisted(() => ({
  getContentItems: vi.fn(async (): Promise<unknown> => ({
    items: [],
    page: 1,
    pageSize: 10,
    total: 0,
  })),
  getPosts: vi.fn(async (): Promise<unknown> => ({
    items: [],
    page: 1,
    pageSize: 10,
    total: 0,
  })),
}))

vi.mock('../../api/modules/public', () => ({ getContentItems: h.getContentItems }))
vi.mock('../../api/modules/community', () => ({ getPosts: h.getPosts }))

import { SearchPage } from './SearchPage'

/** 列表项形状照 ContentModule.summaryMap：分类是对象、时间是 publishedAt / updatedAt。 */
const contentItems = [
  {
    contentId: 'content_announcement-public',
    type: 'ANNOUNCEMENT',
    title: '冬季维护安排',
    summary: '本周六凌晨进行例行维护，预计两小时，期间无法登录。',
    category: { categoryId: 'cat-1', name: '站点公告' },
    publishedAt: '2026-12-01T10:00:00+08:00',
    updatedAt: '2026-12-02T09:30:00+08:00',
  },
]

/** 帖子形状照 CommunityModule.postView：作者是快照对象，回复数是 commentCount。 */
const postItems = [
  {
    postId: 'post-1',
    boardId: 'board-1',
    type: 'DISCUSSION',
    title: '维护窗口能不能挪到周日',
    summary: '周六晚在线人数最多，建议改期。',
    commentCount: 4,
    likeCount: 2,
    viewCount: 30,
    author: { displayNameSnapshot: '白玖', memberGroupSnapshot: 'default' },
    createdAt: '2026-12-02T20:00:00+08:00',
    updatedAt: '2026-12-02T21:00:00+08:00',
  },
]

function renderPage(entry = '/search') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <SearchPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.getContentItems.mockReset()
  h.getPosts.mockReset()
  h.getContentItems.mockResolvedValue({ items: contentItems, page: 1, pageSize: 10, total: 1 })
  h.getPosts.mockResolvedValue({ items: postItems, page: 1, pageSize: 10, total: 1 })
})

describe('全站搜索页', () => {
  it('地址里没有 q 时显示未输入态，且一个接口都不调', () => {
    renderPage('/search')

    expect(screen.getByRole('heading', { name: '输入关键词开始搜索' })).toBeTruthy()
    expect(screen.queryByText('站内内容')).toBeNull()
    expect(h.getContentItems).not.toHaveBeenCalled()
    expect(h.getPosts).not.toHaveBeenCalled()
  })

  it('有 q 时两个接口都带 keyword 调用，两个分区分别渲染结果', async () => {
    renderPage('/search?q=%E7%BB%B4%E6%8A%A4')

    expect(await screen.findByText('冬季维护安排')).toBeTruthy()
    expect(await screen.findByText('维护窗口能不能挪到周日')).toBeTruthy()

    expect(h.getContentItems).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: '维护', page: 1, pageSize: 10 }),
    )
    expect(h.getPosts).toHaveBeenCalledWith(
      expect.objectContaining({ keyword: '维护', page: 1, pageSize: 10 }),
    )
    // 两个分区各自报条数
    expect(screen.getAllByText('共 1 条')).toHaveLength(2)
    // 类型标签来自 content.type 与帖子 type，不是编的板块名
    expect(screen.getByText('公告')).toBeTruthy()
    expect(screen.getByText('讨论')).toBeTruthy()
  })

  it('内容接口 500 时只在内容区报错，帖子区照常渲染', async () => {
    h.getContentItems.mockReset()
    h.getContentItems.mockRejectedValue(new Error('500 content'))

    renderPage('/search?q=%E7%BB%B4%E6%8A%A4')

    expect(await screen.findByText('站内内容检索失败')).toBeTruthy()
    expect(screen.getByText('维护窗口能不能挪到周日')).toBeTruthy()
    // 内容区没有结果时不能冒充「共 0 条」，条数只在成功时出现
    expect(screen.getAllByText('共 1 条')).toHaveLength(1)
    // 失败可重试
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
  })

  it('输入后回车改的是地址（?q=），再由地址触发两个请求', async () => {
    function LocationProbe() {
      const location = useLocation()
      return <p data-testid="location-search">{location.search}</p>
    }

    render(
      <MemoryRouter initialEntries={['/search']}>
        <SearchPage />
        <LocationProbe />
      </MemoryRouter>,
    )

    fireEvent.change(screen.getByLabelText('搜索关键词'), { target: { value: '维护' } })
    fireEvent.submit(screen.getByRole('search'))

    expect(screen.getByTestId('location-search').textContent).toBe(`?q=${encodeURIComponent('维护')}`)
    expect(await screen.findByText('冬季维护安排')).toBeTruthy()
    expect(h.getPosts).toHaveBeenCalledWith(expect.objectContaining({ keyword: '维护' }))
  })
})
