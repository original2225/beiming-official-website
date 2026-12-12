/**
 * 指南页内编辑器 —— 钉三条容易回归的规矩：
 * 1. 没有 operation reason 不许写；
 * 2. 标题不能空；
 * 3. 保存要把 reason 一起带上去（后端靠它进审计）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const getAdminGuide = vi.fn(async (..._args: unknown[]) => ({
  guideId: 'g-1',
  slug: 'g-1',
  title: '如何下载客户端',
  status: 'PUBLISHED',
  visibility: 'PUBLIC',
  type: 'JOIN_GUIDE',
  currentVersion: 8,
}))
const listGuideVersions = vi.fn(async (..._args: unknown[]) => ({
  items: [
    { version: 8, sourceAction: 'update', createdAt: '2026-12-12T00:00:00Z', createdBy: 'u', reason: '改了图片' },
  ],
}))
const patchAdminGuide = vi.fn(async (..._args: unknown[]) => ({}))
const restoreGuideVersion = vi.fn(async (..._args: unknown[]) => ({}))
const transitionAdminGuide = vi.fn(async (..._args: unknown[]) => ({}))

vi.mock('../../api/modules/guideAdmin', () => ({
  getAdminGuide: () => getAdminGuide(),
  listGuideVersions: () => listGuideVersions(),
  patchAdminGuide: (id: string, payload: unknown) => patchAdminGuide(id, payload),
  restoreGuideVersion: (id: string, version: number, reason: string) =>
    restoreGuideVersion(id, version, reason),
  transitionAdminGuide: (id: string, action: string, payload: unknown) =>
    transitionAdminGuide(id, action, payload),
}))

import { GuideInlineEditor } from './GuideInlineEditor'

function renderEditor() {
  return render(
    <GuideInlineEditor
      guideId="g-1"
      initialTitle="如何下载客户端"
      initialSummary=""
      initialBody="# 一、下载\n\n进云盘找整合包。"
      canAdmin
      onCancel={() => {}}
      onSaved={() => {}}
    />,
  )
}

describe('指南页内编辑器', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('没填操作理由时拦下保存', async () => {
    renderEditor()
    await screen.findByText('版本历史')
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))

    expect(await screen.findByText(/先填操作理由/)).toBeTruthy()
    expect(patchAdminGuide).not.toHaveBeenCalled()
  })

  it('标题为空时拦下保存', async () => {
    renderEditor()
    await screen.findByText('版本历史')

    fireEvent.change(screen.getByPlaceholderText(/如何下载客户端并进入服务器/), { target: { value: '' } })
    fireEvent.change(screen.getByPlaceholderText(/更正下载链接/), { target: { value: '验收' } })
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))

    expect(await screen.findByText('标题不能为空')).toBeTruthy()
    expect(patchAdminGuide).not.toHaveBeenCalled()
  })

  it('保存时把正文和 reason 一起提交', async () => {
    renderEditor()
    await screen.findByText('版本历史')

    fireEvent.change(screen.getByPlaceholderText(/更正下载链接/), { target: { value: '更正整合包路径' } })
    fireEvent.click(screen.getByRole('button', { name: '保存草稿' }))

    await waitFor(() => expect(patchAdminGuide).toHaveBeenCalledTimes(1))
    const payload = patchAdminGuide.mock.calls[0][1] as Record<string, unknown>
    expect(patchAdminGuide.mock.calls[0][0]).toBe('g-1')
    expect(payload.reason).toBe('更正整合包路径')
    expect(String(payload.body)).toContain('进云盘找整合包')
  })

  it('版本回滚要把 reason 带上去', async () => {
    renderEditor()
    await screen.findByText('版本历史')

    fireEvent.change(screen.getByPlaceholderText(/更正下载链接/), { target: { value: '回到上一版' } })
    fireEvent.click(screen.getByRole('button', { name: '以此为底稿' }))

    await waitFor(() => expect(restoreGuideVersion).toHaveBeenCalledWith('g-1', 8, '回到上一版'))
  })
})
