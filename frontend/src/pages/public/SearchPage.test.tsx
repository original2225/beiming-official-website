/**
 * 全站搜索页测试 —— 锁住现在的真实实现：
 * 1. 没有 q 时不发请求，显示未输入态；
 * 2. 有 q 时只调一次 `/api/v1/search`（`searchSite`），结果按 scope 分组渲染；
 * 3. 接口失败只在结果区报错并可重试；
 * 4. 输入后回车是改地址，不是把关键词存进组件 state。
 *
 * 历史：这张测试原先 mock 的是 `getContentItems` + `getPosts` 两路旧接口。
 * 搜索换成 Lucene 单接口 `/search` 之后实现改了、测试没跟上，一直红到 12-04。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'

/** vi.hoisted：vi.mock 被提升，工厂引用顶层 const 会 TDZ；返回类型标 Promise<unknown> 防收窄。 */
const h = vi.hoisted(() => ({
  searchSite: vi.fn(async (): Promise<unknown> => ({ keyword: '', total: 0, groups: [] })),
  role: { value: 'MEMBER' as string | null },
}))

vi.mock('../../api/modules/search', () => ({ searchSite: h.searchSite }))
vi.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => (h.role.value ? { role: h.role.value } : null),
}))

import { SearchPage } from './SearchPage'

/** 两条命中：一条 content（带 type），一条 post（带 boardName 与 tags）。 */
const result = {
  keyword: '维护',
  total: 2,
  groups: [
    {
      scope: 'content',
      items: [
        {
          id: 'content_announcement-public',
          kind: 'content',
          type: 'ANNOUNCEMENT',
          title: '冬季维护安排',
          summary: '本周六凌晨进行例行维护，预计两小时，期间无法登录。',
          url: '/announcements/content_announcement-public',
        },
      ],
    },
    {
      scope: 'post',
      items: [
        {
          id: 'post-1',
          kind: 'post',
          title: '维护窗口能不能挪到周日',
          summary: '周六晚在线人数最多，建议改期。',
          boardName: '讨论',
          tags: ['维护', '排期'],
          url: '/community/posts/post-1',
        },
      ],
    },
  ],
}

function renderPage(entry = '/search') {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <SearchPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.searchSite.mockReset()
  h.searchSite.mockResolvedValue(result)
  h.role.value = 'MEMBER'
})

describe('全站搜索页', () => {
  it('地址里没有 q 时显示未输入态，且一个接口都不调', () => {
    renderPage('/search')

    expect(screen.getByRole('heading', { name: '输入关键词开始搜索' })).toBeTruthy()
    expect(screen.queryByText('站内内容')).toBeNull()
    expect(h.searchSite).not.toHaveBeenCalled()
  })

  it('有 q 时只调一次 searchSite，结果按 scope 分组渲染', async () => {
    renderPage('/search?q=%E7%BB%B4%E6%8A%A4')

    expect(await screen.findByText('冬季维护安排')).toBeTruthy()
    expect(screen.getByText('维护窗口能不能挪到周日')).toBeTruthy()
    expect(h.searchSite).toHaveBeenCalledTimes(1)
    expect(h.searchSite).toHaveBeenCalledWith('维护', 10)

    expect(screen.getByRole('heading', { name: '站内内容' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: '社区帖子' })).toBeTruthy()
    expect(screen.getAllByText('共 1 条')).toHaveLength(2)
    expect(screen.getByText('公告')).toBeTruthy()
    expect(screen.getByText('讨论')).toBeTruthy()
    expect(screen.getByText('#维护')).toBeTruthy()
  })

  it('接口失败时报错并可重试，重试成功后渲染结果', async () => {
    h.searchSite.mockRejectedValueOnce(new Error('500 search'))

    renderPage('/search?q=%E7%BB%B4%E6%8A%A4')

    expect(await screen.findByText('搜索暂时不可用')).toBeTruthy()
    expect(screen.queryByText('共 1 条')).toBeNull()

    h.searchSite.mockResolvedValueOnce(result)
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('冬季维护安排')).toBeTruthy()
  })

  it('没有任何命中且没有快捷入口时，给栏目浏览的兜底', async () => {
    h.searchSite.mockResolvedValue({ keyword: 'zzz', total: 0, groups: [] })

    renderPage('/search?q=zzz')

    expect(await screen.findByText('没有找到与「zzz」相关的内容')).toBeTruthy()
    expect(screen.getByRole('link', { name: '指南' })).toBeTruthy()
  })

  it('搜「邀请」时给出站内入口，管理员多一个邀请码管理', async () => {
    h.searchSite.mockResolvedValue({ keyword: '邀请', total: 0, groups: [] })

    renderPage('/search?q=%E9%82%80%E8%AF%B7')

    expect(await screen.findByRole('heading', { name: '站内入口' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /我的邀请码/ })).toBeTruthy()
    expect(screen.queryByRole('link', { name: /邀请码管理/ })).toBeNull()
  })

  it('输入后回车改的是地址（?q=），再由地址触发请求', async () => {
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
    expect(h.searchSite).toHaveBeenCalledWith('维护', 10)
  })
})
