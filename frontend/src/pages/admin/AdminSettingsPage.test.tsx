/**
 * 后台设置页 — 保存时的请求体。
 *
 * 这页唯一容易写坏的地方是 PATCH 的 body：`reason` 和 `idempotencyKey` 缺一个后端就 400，
 * `items` 只该带真正改动过的项（带全量会被当成「全部修改」写进审计）。
 */
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest'
import { render, waitFor, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const settings = {
  items: [
    {
      key: 'dashboard.refreshSeconds',
      scope: 'DASHBOARD',
      valueType: 'INTEGER',
      value: 30,
      description: 'Dashboard refresh interval.',
      highImpact: false,
      updatedBy: 'system',
      updatedAt: '2026-05-22T12:00:00Z',
    },
    {
      key: 'navigation.showPlaceholders',
      scope: 'NAVIGATION',
      valueType: 'BOOLEAN',
      value: true,
      description: 'Show not implemented module placeholders.',
      highImpact: false,
      updatedBy: 'system',
      updatedAt: '2026-05-22T12:00:00Z',
    },
  ],
  layout: {
    dashboardCards: ['todos', 'metrics', 'health'],
    navigationModuleOrder: ['AUTH', 'PROFILE', 'ADMIN'],
    hiddenModules: [],
    quickActions: [{ key: 'content-review', targetRoute: '/admin/content' }],
  },
  modules: [],
}

const updateAdminSettings = vi.fn(async (_body: unknown) => ({ ...settings }))

vi.mock('../../api/modules/admin', () => ({
  getAdminSettings: vi.fn(async () => settings),
  updateAdminSettings: (body: unknown) => updateAdminSettings(body),
}))

import { AdminSettingsPage } from './AdminSettingsPage'

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminSettingsPage />
    </MemoryRouter>,
  )

describe('后台设置页', () => {
  beforeEach(() => updateAdminSettings.mockClear())
  afterEach(() => cleanup())

  it('渲染设置项与布局', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getByText('dashboard.refreshSeconds')).toBeTruthy()
    }, { timeout: 5000 })
    const body = document.body.textContent ?? ''
    expect(body).toContain('navigation.showPlaceholders')
    expect(body).toContain('仪表盘卡片')
    expect(body).toContain('隐藏模块')
    expect(body).toContain('content-review')
  })

  it('理由为空时不发请求', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getByText('dashboard.refreshSeconds')).toBeTruthy()
    }, { timeout: 5000 })
    const number = screen.getByLabelText('dashboard.refreshSeconds') as HTMLInputElement
    fireEvent.change(number, { target: { value: '60' } })
    fireEvent.click(screen.getByRole('button', { name: /保存/ }))
    await waitFor(() => {
      expect(document.body.textContent).toContain('请填写变更理由')
    })
    expect(updateAdminSettings).not.toHaveBeenCalled()
  })

  it('只提交改动项，并带上 reason 与 idempotencyKey', async () => {
    renderPage()
    await waitFor(() => {
      expect(screen.getByText('dashboard.refreshSeconds')).toBeTruthy()
    }, { timeout: 5000 })
    const number = screen.getByLabelText('dashboard.refreshSeconds') as HTMLInputElement
    fireEvent.change(number, { target: { value: '60' } })
    fireEvent.change(screen.getByLabelText('变更理由'), { target: { value: '调快刷新' } })
    fireEvent.click(screen.getByRole('button', { name: /保存/ }))

    await waitFor(() => {
      expect(updateAdminSettings).toHaveBeenCalledTimes(1)
    })
    const body = updateAdminSettings.mock.calls[0][0] as {
      reason: string
      idempotencyKey: string
      items?: Array<{ key: string; value: unknown }>
      layout?: unknown
    }
    expect(body.reason).toBe('调快刷新')
    expect(body.idempotencyKey.length).toBeGreaterThanOrEqual(8)
    expect(body.items).toEqual([{ key: 'dashboard.refreshSeconds', value: 60 }])
    // 没动布局就别把 layout 塞进 body
    expect(body.layout).toBeUndefined()
  })
})
