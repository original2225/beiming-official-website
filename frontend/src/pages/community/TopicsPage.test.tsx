/**
 * 话题广场 —— 榜单只有 50 条上限、没有分页，所以这里锁的是本地搜索/排序与两种空态。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ getTopics: vi.fn() }))
vi.mock('../../api/modules/community', () => ({ getTopics: h.getTopics }))

import { TopicsPage } from './TopicsPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <TopicsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.getTopics.mockReset()
  h.getTopics.mockResolvedValue([
    { tag: '红石', postCount: 3 },
    { tag: '公告', postCount: 11 },
  ])
})

describe('话题广场', () => {
  it('按帖子数排序，并显示话题总数', async () => {
    renderPage()
    expect(await screen.findByText('公告')).toBeTruthy()
    expect(screen.getByText('共 2 个话题')).toBeTruthy()

    const tags = screen.getAllByText(/^(公告|红石)$/).map((el) => el.textContent)
    expect(tags).toEqual(['公告', '红石'])
    expect(h.getTopics).toHaveBeenCalledTimes(1)
  })

  it('搜索只匹配名称，无结果时给可清空的空态', async () => {
    renderPage()
    await screen.findByText('公告')

    const input = screen.getByPlaceholderText('按名称找话题')
    fireEvent.change(input, { target: { value: '红' } })
    expect(screen.queryByText('公告')).toBeNull()
    expect(screen.getByText('共 2 个话题 · 匹配 1 个')).toBeTruthy()

    fireEvent.change(input, { target: { value: '不存在的标签' } })
    expect(await screen.findByText('没有匹配的话题')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
    expect(await screen.findByText('公告')).toBeTruthy()
  })

  it('按名称排序时用汉字序', async () => {
    renderPage()
    await screen.findByText('公告')

    fireEvent.click(screen.getByRole('button', { name: '按名称' }))
    const tags = screen.getAllByText(/^(公告|红石)$/).map((el) => el.textContent)
    // localeCompare 中文：公(0x516C) < 红(0x7EA2)
    expect(tags).toEqual(['公告', '红石'])
  })

  it('真正空榜时说「还没有话题」，不冒充搜索空态', async () => {
    h.getTopics.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText('还没有话题')).toBeTruthy()
    expect(screen.queryByText('没有匹配的话题')).toBeNull()
  })

  it('接口失败给错误态而不是空态', async () => {
    h.getTopics.mockRejectedValue(new Error('boom'))
    renderPage()
    expect(await screen.findByText('话题暂时取不到，请稍后再试。')).toBeTruthy()
    expect(screen.queryByText('还没有话题')).toBeNull()
  })
})
