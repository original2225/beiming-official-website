/**
 * 模块状态页 — 必须把后端的「没落库」原样显示出来。
 *
 * 这页的意义就是不让 `storageMode=IN_MEMORY` 和 `productionGaps` 被藏起来：
 * 藏了后台就变成一句「一切正常」的假话，而重启丢数据恰恰最该被看见。
 */
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const modules = [
  {
    moduleKey: 'AUTH',
    name: 'Auth',
    description: 'Auth management entry.',
    status: 'AVAILABLE',
    implemented: true,
    enabled: true,
    badgeCount: 1,
    health: { storageMode: 'IN_MEMORY', degraded: false, status: 'AVAILABLE' },
  },
  {
    moduleKey: 'PROFILE',
    name: 'Profile',
    description: 'Profile management entry.',
    status: 'AVAILABLE',
    implemented: true,
    enabled: true,
    badgeCount: 0,
    health: { storageMode: 'POSTGRESQL', degraded: true, status: 'AVAILABLE' },
  },
]

vi.mock('../../api/modules/admin', () => ({
  getAdminModules: vi.fn(async () => ({ items: modules })),
}))

import { AdminModulesPage } from './AdminModulesPage'

describe('模块状态页', () => {
  afterEach(() => cleanup())

  it('存储模式与降级标记原样显示，不粉饰', async () => {
    render(
      <MemoryRouter>
        <AdminModulesPage />
      </MemoryRouter>,
    )
    await waitFor(() => {
      // 2026-12-08 中文化：卡片名走 MODULE_KEY_LABELS，Auth → 账号认证。
      expect(screen.getByText('账号认证')).toBeTruthy()
    }, { timeout: 5000 })
    const body = document.body.textContent ?? ''
    // 界面文案是中文，但**后端原码必须还留着**（挂 title）：不粉饰这条底线不变。
    expect(body).toContain('内存态')
    expect(body).toContain('已落库')
    expect(screen.getByTitle('IN_MEMORY')).toBeTruthy()
    expect(screen.getByTitle('POSTGRESQL')).toBeTruthy()
    expect(body).toContain('降级')
    expect(body).toContain('待办 1')
  })

  it('每张卡片链到模块详情', async () => {
    render(
      <MemoryRouter>
        <AdminModulesPage />
      </MemoryRouter>,
    )
    await waitFor(() => {
      expect(screen.getByText('账号认证')).toBeTruthy()
    }, { timeout: 5000 })
    const links = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(links).toContain('/admin/modules/AUTH')
    expect(links).toContain('/admin/modules/PROFILE')
  })
})
