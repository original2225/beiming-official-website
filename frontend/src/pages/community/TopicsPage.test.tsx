/**
 * 话题广场 —— 2026-12-06 后端补了真分页（page/pageSize/keyword/sort），
 * 所以这里锁的是「参数真的发给后端」和两种空态，而不是前端本地筛选。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({ getTopicPage: vi.fn() }))
vi.mock('../../api/modules/community', () => ({ getTopicPage: h.getTopicPage, getTopics: vi.fn() }))

import { TopicsPage } from './TopicsPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <TopicsPage />
    </MemoryRouter>,
  )
}

const pageOf = (items: Array<{ tag: string; postCount: number }>, total = items.length) => ({
  items,
  page: 1,
  pageSize: 30,
  total,
})

beforeEach(() => {
  h.getTopicPage.mockReset()
  h.getTopicPage.mockResolvedValue(pageOf([
    { tag: '公告', postCount: 11 },
    { tag: '红石', postCount: 3 },
  ]))
})

describe('话题广场', () => {
  it('首屏带分页参数请求，总数取响应 total 而不是本页条数', async () => {
    h.getTopicPage.mockResolvedValue(pageOf([{ tag: '公告', postCount: 11 }], 42))
    renderPage()

    expect(await screen.findByText('公告')).toBeTruthy()
    expect(h.getTopicPage).toHaveBeenCalledWith(expect.objectContaining({ page: 1, pageSize: 30, sort: 'postCount_desc' }))
    expect(screen.getByText(/共 42 个话题/)).toBeTruthy()
    expect(screen.getByText(/第 1 \/ 2 页/)).toBeTruthy()
  })

  it('搜索交给后端：提交后带 keyword，并显示检索条件', async () => {
    h.getTopicPage.mockResolvedValue(pageOf([{ tag: '红石', postCount: 3 }], 1))
    renderPage()
    await screen.findByText('红石')

    fireEvent.change(screen.getByLabelText('按名称找话题'), { target: { value: '红' } })
    fireEvent.click(screen.getByRole('button', { name: '检索' }))

    await waitFor(() => expect(h.getTopicPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: '红', page: 1 })))
    expect(screen.getByText(/检索「红」/)).toBeTruthy()
  })

  it('按名称排序把 sort=tag_asc 交给后端，并回到第一页', async () => {
    renderPage()
    await screen.findByText('公告')

    fireEvent.click(screen.getByRole('button', { name: '按名称' }))

    await waitFor(() => expect(h.getTopicPage).toHaveBeenLastCalledWith(expect.objectContaining({ sort: 'tag_asc', page: 1 })))
  })

  it('翻页把 page 带给后端', async () => {
    h.getTopicPage.mockResolvedValue(pageOf([{ tag: '公告', postCount: 11 }], 42))
    renderPage()
    await screen.findByText('公告')

    fireEvent.click(screen.getByRole('button', { name: '下一页' }))

    await waitFor(() => expect(h.getTopicPage).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 })))
  })

  it('搜索无结果说「没有匹配的话题」，可一键清空', async () => {
    renderPage()
    await screen.findByText('公告')

    h.getTopicPage.mockResolvedValue(pageOf([], 0))
    fireEvent.change(screen.getByLabelText('按名称找话题'), { target: { value: '不存在的标签' } })
    fireEvent.click(screen.getByRole('button', { name: '检索' }))

    expect(await screen.findByText('没有匹配的话题')).toBeTruthy()

    h.getTopicPage.mockResolvedValue(pageOf([{ tag: '公告', postCount: 11 }]))
    fireEvent.click(screen.getByRole('button', { name: '清空搜索' }))
    await waitFor(() => expect(h.getTopicPage).toHaveBeenLastCalledWith(expect.objectContaining({ keyword: undefined })))
    expect(await screen.findByText('公告')).toBeTruthy()
  })

  it('真正空榜时说「还没有话题」，不冒充搜索空态', async () => {
    h.getTopicPage.mockResolvedValue(pageOf([]))
    renderPage()
    expect(await screen.findByText('还没有话题')).toBeTruthy()
    expect(screen.queryByText('没有匹配的话题')).toBeNull()
  })

  it('接口失败给错误态而不是空态', async () => {
    h.getTopicPage.mockRejectedValue(new Error('boom'))
    renderPage()
    expect(await screen.findByText('话题暂时取不到，请稍后再试。')).toBeTruthy()
    expect(screen.queryByText('还没有话题')).toBeNull()
  })
})
