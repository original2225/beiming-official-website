import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { fireEvent } from '@testing-library/react'
import { GuideSubmitDrawer } from './GuideSubmitDrawer'

const createMyGuide = vi.fn()
const submitMyGuide = vi.fn()
const getGuideCategories = vi.fn()

vi.mock('../../api/modules/guideAdmin', () => ({
  createMyGuide: (...args: unknown[]) => createMyGuide(...args),
  submitMyGuide: (...args: unknown[]) => submitMyGuide(...args),
}))

vi.mock('../../api/modules/public', () => ({
  getGuideCategories: () => getGuideCategories(),
}))

beforeEach(() => {
  vi.clearAllMocks()
  getGuideCategories.mockResolvedValue({
    items: [
      { categoryId: 'cat-guide-basics', name: '1-基本信息', archived: false },
      { categoryId: 'cat-guide-old', name: '已归档章节', archived: true },
    ],
  })
  createMyGuide.mockResolvedValue({ guideId: 'guide-abc-1' })
  submitMyGuide.mockResolvedValue({ guideId: 'guide-abc-1', status: 'PENDING_REVIEW' })
})

describe('GuideSubmitDrawer', () => {
  it('章节下拉取 /guides/categories 并滤掉归档', async () => {
    render(<GuideSubmitDrawer onClose={() => {}} onDone={() => {}} />)
    await waitFor(() => expect(getGuideCategories).toHaveBeenCalled())
    const select = await screen.findByRole('combobox', { name: /章节/i }).catch(() => null)
    // 章节下拉是第二个 select
    const selects = screen.getAllByRole('combobox')
    const names = Array.from((selects[1] as HTMLSelectElement).options).map((o) => o.textContent)
    expect(names).toContain('1-基本信息')
    expect(names).not.toContain('已归档章节')
    expect(select).toBeTruthy()
  })

  it('标题太短不提交，直接提示', async () => {
    const onDone = vi.fn()
    render(<GuideSubmitDrawer onClose={() => {}} onDone={onDone} />)
    fireEvent.change(screen.getByPlaceholderText('这篇指南讲什么'), { target: { value: '短' } })
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }))
    expect(await screen.findByText('标题至少 2 个字')).toBeTruthy()
    expect(createMyGuide).not.toHaveBeenCalled()
    expect(onDone).not.toHaveBeenCalled()
  })

  it('存草稿只调 createMyGuide，不再提交审核', async () => {
    const onDone = vi.fn()
    render(<GuideSubmitDrawer onClose={() => {}} onDone={onDone} />)
    await waitFor(() => expect(getGuideCategories).toHaveBeenCalled())
    fireEvent.change(screen.getByPlaceholderText('这篇指南讲什么'), { target: { value: '传送点怎么用' } })
    fireEvent.change(screen.getByPlaceholderText(/Markdown/), { target: { value: '## 正文\n\n传送点只能在本服之间跳。' } })
    fireEvent.click(screen.getByRole('button', { name: '存草稿' }))
    await waitFor(() => expect(createMyGuide).toHaveBeenCalledTimes(1))
    expect(submitMyGuide).not.toHaveBeenCalled()
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('草稿已保存'))
  })

  it('保存并提交审核会连着调 submitMyGuide', async () => {
    const onDone = vi.fn()
    render(<GuideSubmitDrawer onClose={() => {}} onDone={onDone} />)
    await waitFor(() => expect(getGuideCategories).toHaveBeenCalled())
    fireEvent.change(screen.getByPlaceholderText('这篇指南讲什么'), { target: { value: '传送点怎么用' } })
    fireEvent.change(screen.getByPlaceholderText(/Markdown/), { target: { value: '## 正文\n\n传送点只能在本服之间跳。' } })
    fireEvent.click(screen.getByRole('button', { name: '保存并提交审核' }))
    await waitFor(() => expect(submitMyGuide).toHaveBeenCalledWith('guide-abc-1', expect.any(String)))
    expect(onDone).toHaveBeenCalledWith(expect.stringContaining('已提交审核'))
  })
})
