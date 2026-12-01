/**
 * 用户管理页 — 角色列的读法 + 服主专属的指派入口。
 *
 * 背景（2026-12-01 花蝉定的规格）：服主（OWNER）直接指派超级管理员；超管免审核，管理员负责审核。
 * 后端 PUT /auth/admin/users/{id}/roles 是 requireOwner，所以前端也必须只给 OWNER 显示下拉。
 *
 * 这里专门盯住三个字段名对不上的坑（都是真踩过的）：
 * 1. 后端 userSummary 返的是 `id`，不是 `userId` —— 按 userId 读永远是 undefined
 * 2. 后端返的是 `roles` 数组，不是单个 `role`
 * 3. 角色列原先渲染的是 `status`（用户状态），显示成"活跃/禁用"
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import type { Role } from '../../types/common'

const users = [
  { id: 'usr_owner', username: 'huachan', roles: ['OWNER'] as Role[], status: 'ACTIVE', createdAt: '2026-01-01' },
  { id: 'usr_admin', username: 'chaoguan', roles: ['ADMIN'] as Role[], status: 'ACTIVE', createdAt: '2026-01-02' },
  { id: 'usr_helper', username: 'guanli', roles: ['HELPER'] as Role[], status: 'ACTIVE', createdAt: '2026-01-03' },
  { id: 'usr_player', username: 'wanjia', roles: ['USER'] as Role[], status: 'ACTIVE', createdAt: '2026-01-04' },
]

let currentRole: Role = 'OWNER'

vi.mock('../../store/authStore', () => ({
  useAuthStore: () => ({ user: { userId: 'usr_owner', username: 'huachan', role: currentRole, permissions: [] } }),
}))

vi.mock('../../api/modules/admin', () => ({
  getAdminUsers: vi.fn(async () => ({ items: users, total: users.length, page: 1, pageSize: 20 })),
  updateUserRoles: vi.fn(async () => ({})),
}))

import { AdminUsersPage } from './AdminUsersPage'

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminUsersPage />
    </MemoryRouter>,
  )

/** 等表格渲染出来：jsdom 没有布局，用 table 元素出现当「数据到了」的信号 */
const waitTable = async () => {
  await waitFor(() => {
    expect(document.querySelector('table')).toBeTruthy()
  }, { timeout: 5000 })
}

describe('用户管理页 — 角色列', () => {
  // 没有全局 setup 自动 cleanup，不清的话上一个用例的表格会留在 document 里，
  // 下拉数量变成 3→6→9 累积，断言全部错位。
  afterEach(() => cleanup())

  beforeEach(() => {
    currentRole = 'OWNER'
  })

  it('角色列显示中文角色名，不再显示用户状态', async () => {
    renderPage()
    await waitTable()
    const body = document.body.textContent ?? ''
    expect(body).toContain('服主')
    expect(body).toContain('超级管理员')
    expect(body).toContain('管理员')
    expect(body).toContain('玩家')
    // 四个账号的 status 都是 ACTIVE；如果角色列还在渲染 status，这里会出现"活跃"
    expect(screen.queryByText('活跃')).toBeNull()
  })

  it('服主登录时，非 OWNER 的行有可改角色的下拉', async () => {
    renderPage()
    await waitTable()
    await waitFor(() => {
      // OWNER 自己那行不给下拉，其余 3 行给
      expect(screen.queryAllByRole('combobox').length).toBe(3)
    })
  })

  it('服主自己那行没有下拉（后端也不允许改 OWNER）', async () => {
    renderPage()
    await waitTable()
    await waitFor(() => {
      expect(screen.queryAllByRole('combobox').length).toBe(3)
    })
    const labels = screen.queryAllByRole('combobox').map((s) => s.getAttribute('aria-label'))
    expect(labels.some((l) => l?.includes('huachan'))).toBe(false)
    expect(labels.some((l) => l?.includes('chaoguan'))).toBe(true)
  })

  it.each(['ADMIN', 'HELPER', 'USER'] as Role[])('角色为 %s 时一个下拉都没有', async (role) => {
    currentRole = role
    renderPage()
    await waitTable()
    expect(screen.queryAllByRole('combobox').length).toBe(0)
  })
})
