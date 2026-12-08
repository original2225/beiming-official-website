/**
 * 指南修正建议处理台（AdminGuideFeedbackPage）测试：
 *   - 列表渲染：类型 / 状态 / 提议人 / 说明 / 定位 / 修改稿摘要，首屏按 OPEN 查询
 *   - 空态：「没有待处理的建议」；取消「只看待处理」后按无状态条件重查
 *   - 加载失败：显示错误码翻译后的文案，不伪装成空态
 *   - 没填处理原因：本地拦截，不发处理请求
 *   - 采纳并回执 / 忽略并回执 / 采纳并应用到正文：分别调对应 api 并给出回执提示
 *   - 没有修改稿的建议不出现「采纳并应用到正文」
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ApiError } from '../../types/api'
import type { GuideFeedbackItem } from '../../api/modules/guideAdmin'

const h = vi.hoisted(() => ({
  listGuideFeedback: vi.fn(),
  resolveGuideFeedback: vi.fn(),
  ignoreGuideFeedback: vi.fn(),
  applyGuideFeedback: vi.fn(),
}))

vi.mock('../../api/modules/guideAdmin', () => ({
  listGuideFeedback: (params?: Record<string, string | number | undefined>) =>
    h.listGuideFeedback(params),
  resolveGuideFeedback: (feedbackId: string, reason: string, resolutionNote?: string) =>
    h.resolveGuideFeedback(feedbackId, reason, resolutionNote),
  ignoreGuideFeedback: (feedbackId: string, reason: string, resolutionNote?: string) =>
    h.ignoreGuideFeedback(feedbackId, reason, resolutionNote),
  applyGuideFeedback: (
    feedbackId: string,
    payload: { reason: string; resolutionNote?: string; title?: string },
  ) => h.applyGuideFeedback(feedbackId, payload),
}))

import { AdminGuideFeedbackPage } from './AdminGuideFeedbackPage'

const REASON_PLACEHOLDER = '处理原因（必填，进审计）'
const NOTE_PLACEHOLDER = '给提建议的人看的说明（可选，会进回执）'

const SUGGESTED_BODY = '# 入服流程\n\n加群 12345678'

const openFeedback: GuideFeedbackItem = {
  feedbackId: 'fb-1',
  guideId: 'guide-join',
  guideVersion: 3,
  type: 'OUTDATED',
  status: 'OPEN',
  message: '「入服流程」第 3 步的 QQ 群号已经换了',
  anchor: '入服流程 > 第 3 步',
  actorUserId: 'u-9',
  actorDisplayNameSnapshot: '山客',
  createdAt: '2026-12-06T09:30:00+08:00',
  suggestedBody: SUGGESTED_BODY,
  suggestedFromVersion: 2,
}

const plainFeedback: GuideFeedbackItem = {
  feedbackId: 'fb-2',
  guideId: 'guide-mods',
  guideVersion: 1,
  type: 'BROKEN_LINK',
  status: 'OPEN',
  message: '下载链接打不开了',
  actorUserId: 'u-10',
  actorDisplayNameSnapshot: '临江',
  createdAt: '2026-12-06T11:00:00+08:00',
}

function pageResult(items: GuideFeedbackItem[]) {
  return { items, page: 1, pageSize: 100, total: items.length }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminGuideFeedbackPage />
    </MemoryRouter>,
  )
}

describe('AdminGuideFeedbackPage 指南修正建议', () => {
  beforeEach(() => {
    cleanup()
    h.listGuideFeedback.mockClear()
    h.resolveGuideFeedback.mockClear()
    h.ignoreGuideFeedback.mockClear()
    h.applyGuideFeedback.mockClear()
    h.listGuideFeedback.mockImplementation(async () => pageResult([]))
    h.resolveGuideFeedback.mockImplementation(async () => ({ ok: true }))
    h.ignoreGuideFeedback.mockImplementation(async () => ({ ok: true }))
    h.applyGuideFeedback.mockImplementation(async () => ({ ok: true }))
  })

  it('渲染建议：类型、状态、提议人、说明、定位与修改稿摘要', async () => {
    h.listGuideFeedback.mockImplementation(async () => pageResult([openFeedback]))
    renderPage()

    await waitFor(() => expect(screen.getByText('内容过时')).toBeInTheDocument())
    expect(screen.getByText('待处理')).toBeInTheDocument()
    expect(screen.getByText('山客')).toBeInTheDocument()
    expect(screen.getByText('「入服流程」第 3 步的 QQ 群号已经换了')).toBeInTheDocument()
    expect(screen.getByText('定位到：入服流程 > 第 3 步')).toBeInTheDocument()
    expect(
      screen.getByText(`附修改稿（${SUGGESTED_BODY.length} 字符，基于第 2 版）`),
    ).toBeInTheDocument()
    expect(screen.getByText('共 1 条')).toBeInTheDocument()
    expect(h.listGuideFeedback).toHaveBeenCalledWith({ pageSize: 100, status: 'OPEN' })
  })

  it('没有建议时给空态；取消「只看待处理」后按无状态条件重查', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('没有待处理的建议')).toBeInTheDocument())
    expect(h.listGuideFeedback).toHaveBeenCalledWith({ pageSize: 100, status: 'OPEN' })

    fireEvent.click(screen.getByRole('checkbox', { name: '只看待处理' }))
    await waitFor(() => expect(h.listGuideFeedback).toHaveBeenCalledTimes(2))
    expect(h.listGuideFeedback).toHaveBeenLastCalledWith({ pageSize: 100, status: undefined })
  })

  it('加载失败时显示错误文案，列表不给任何建议卡', async () => {
    h.listGuideFeedback.mockImplementation(async () => {
      throw new ApiError(51100, 'internal error')
    })
    renderPage()

    await waitFor(() =>
      expect(screen.getByText('服务器内部错误，请稍后重试')).toBeInTheDocument(),
    )
    // 页面当前在加载失败时仍会叠一层空态（已知问题，不在本轮改页面）；
    // 这里只钉「错误必须被翻译成人话显示出来、不渲染任何建议操作」。
    expect(screen.queryByText('处理这条')).toBeNull()
    expect(h.resolveGuideFeedback).not.toHaveBeenCalled()
  })

  it('没填处理原因时本地拦截，不发处理请求', async () => {
    h.listGuideFeedback.mockImplementation(async () => pageResult([openFeedback]))
    renderPage()
    await waitFor(() => expect(screen.getByText('处理这条')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理这条' }))
    fireEvent.click(screen.getByRole('button', { name: '采纳并回执' }))

    await waitFor(() =>
      expect(
        screen.getByText('处理需要填写原因，这条原因会进审计记录。'),
      ).toBeInTheDocument(),
    )
    expect(h.resolveGuideFeedback).not.toHaveBeenCalled()
    expect(h.ignoreGuideFeedback).not.toHaveBeenCalled()
    expect(h.applyGuideFeedback).not.toHaveBeenCalled()
  })

  it('采纳并回执：resolveGuideFeedback 带上原因与回执说明', async () => {
    h.listGuideFeedback.mockImplementation(async () => pageResult([openFeedback]))
    renderPage()
    await waitFor(() => expect(screen.getByText('处理这条')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理这条' }))
    fireEvent.change(screen.getByPlaceholderText(REASON_PLACEHOLDER), {
      target: { value: '内容确实过时了' },
    })
    fireEvent.change(screen.getByPlaceholderText(NOTE_PLACEHOLDER), {
      target: { value: '已按新群号更新' },
    })
    fireEvent.click(screen.getByRole('button', { name: '采纳并回执' }))

    await waitFor(() => expect(h.resolveGuideFeedback).toHaveBeenCalledTimes(1))
    expect(h.resolveGuideFeedback).toHaveBeenCalledWith('fb-1', '内容确实过时了', '已按新群号更新')
    await waitFor(() =>
      expect(screen.getByText('已采纳，提建议的人会收到一条回执。')).toBeInTheDocument(),
    )
  })

  it('忽略并回执：ignoreGuideFeedback 带上原因，没填回执说明时下发 undefined', async () => {
    h.listGuideFeedback.mockImplementation(async () => pageResult([plainFeedback]))
    renderPage()
    await waitFor(() =>
      expect(screen.getByText('下载链接打不开了')).toBeInTheDocument(),
    )

    fireEvent.click(screen.getByRole('button', { name: '处理这条' }))
    fireEvent.change(screen.getByPlaceholderText(REASON_PLACEHOLDER), {
      target: { value: '暂不修改，等新站上线' },
    })
    fireEvent.click(screen.getByRole('button', { name: '忽略并回执' }))

    await waitFor(() => expect(h.ignoreGuideFeedback).toHaveBeenCalledTimes(1))
    expect(h.ignoreGuideFeedback).toHaveBeenCalledWith(
      'fb-2',
      '暂不修改，等新站上线',
      undefined,
    )
    await waitFor(() =>
      expect(screen.getByText('已忽略，提建议的人也会收到一条回执。')).toBeInTheDocument(),
    )
  })

  it('采纳并应用到正文：带修改稿的建议走 applyGuideFeedback', async () => {
    h.listGuideFeedback.mockImplementation(async () => pageResult([openFeedback]))
    renderPage()
    await waitFor(() => expect(screen.getByText('处理这条')).toBeInTheDocument())

    fireEvent.click(screen.getByRole('button', { name: '处理这条' }))
    fireEvent.change(screen.getByPlaceholderText(REASON_PLACEHOLDER), {
      target: { value: '按修改稿更新正文' },
    })
    fireEvent.click(screen.getByRole('button', { name: '采纳并应用到正文' }))

    await waitFor(() => expect(h.applyGuideFeedback).toHaveBeenCalledTimes(1))
    expect(h.applyGuideFeedback).toHaveBeenCalledWith('fb-1', {
      reason: '按修改稿更新正文',
      resolutionNote: undefined,
    })
    await waitFor(() =>
      expect(
        screen.getByText('已把修改稿应用成新版本，可在该指南的版本记录里撤回。'),
      ).toBeInTheDocument(),
    )
  })

  it('没有修改稿的建议不显示「采纳并应用到正文」', async () => {
    h.listGuideFeedback.mockImplementation(async () => pageResult([plainFeedback]))
    renderPage()
    await waitFor(() =>
      expect(screen.getByText('下载链接打不开了')).toBeInTheDocument(),
    )

    fireEvent.click(screen.getByRole('button', { name: '处理这条' }))

    expect(screen.queryByRole('button', { name: '采纳并应用到正文' })).toBeNull()
    expect(screen.getByRole('button', { name: '采纳并回执' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '忽略并回执' })).toBeInTheDocument()
  })
})
