/**
 * 发帖页：三个必填项缺失时必须分别给出具体提示，
 * 不能只弹一句「请填写完整」。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const getBoards = vi.fn(async () => [
  { boardId: 'board-1', name: '综合讨论', description: '默认公开社区板块', tags: ['公告'] },
])
const getTopics = vi.fn(async () => [{ tag: '公告', postCount: 1 }])
const createPost = vi.fn(async () => ({ postId: 'post-1' }))
const submitPost = vi.fn(async () => ({ postId: 'post-1', status: 'PENDING_REVIEW' }))

vi.mock('../../api/modules/community', () => ({
  getBoards: (...args: unknown[]) => getBoards(...(args as [])),
  getTopics: (...args: unknown[]) => getTopics(...(args as [])),
  createPost: (...args: unknown[]) => createPost(...(args as [])),
  submitPost: (...args: unknown[]) => submitPost(...(args as [])),
}))

import { NewPostPage } from './NewPostPage'

describe('NewPostPage 校验', () => {
  beforeEach(() => {
    getBoards.mockClear()
    getTopics.mockClear()
    createPost.mockClear()
    submitPost.mockClear()
  })

  it('板块、标题、正文缺失时分别提示', async () => {
    render(
      <MemoryRouter>
        <NewPostPage />
      </MemoryRouter>,
    )

    await screen.findByRole('option', { name: '综合讨论' })
    fireEvent.click(screen.getByRole('button', { name: '发布' }))

    expect(await screen.findByText('请选择要发布到的板块。')).toBeTruthy()
    expect(screen.getByText('请填写帖子标题。')).toBeTruthy()
    expect(screen.getByText('请填写帖子正文。')).toBeTruthy()
    expect(createPost).not.toHaveBeenCalled()
  })

  it('只缺正文时只提示正文', async () => {
    render(
      <MemoryRouter>
        <NewPostPage />
      </MemoryRouter>,
    )

    await screen.findByRole('option', { name: '综合讨论' })
    fireEvent.change(screen.getByLabelText('板块'), { target: { value: 'board-1' } })
    fireEvent.change(screen.getByLabelText('帖子标题'), { target: { value: '红石电路求助' } })
    fireEvent.click(screen.getByRole('button', { name: '发布' }))

    expect(await screen.findByText('请填写帖子正文。')).toBeTruthy()
    expect(screen.queryByText('请填写帖子标题。')).toBeNull()
    expect(screen.queryByText('请选择要发布到的板块。')).toBeNull()
  })
})
