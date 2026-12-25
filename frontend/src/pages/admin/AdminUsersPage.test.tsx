/**
 * 用户管理页 —— 锁住两个写动作的权限口径与必填理由。
 * 角色：requireOwner；状态：requireAdmin，但非服主不能动服主、唯一服主不能被禁用。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({
  getAdminUsers: vi.fn(),
  updateAdminUser: vi.fn(),
  updateUserRoles: vi.fn(),
}))

vi.mock('../../api/modules/admin', () => ({
  getAdminUsers: h.getAdminUsers,
  updateAdminUser: h.updateAdminUser,
  updateUserRoles: h.updateUserRoles,
}))

import { AdminUsersPage } from './AdminUsersPage'
import { useAuthStore } from '../../store/authStore'

const users = [
  { id: 'u-1', publicId: '丙午-0001', username: 'huachan', roles: ['OWNER'], status: 'ACTIVE', createdAt: '2025-01-01' },
  { id: 'u-2', publicId: '丙午-0007', username: 'chengzi', roles: ['USER'], status: 'ACTIVE', createdAt: '2026-03-01' },
  { id: 'u-3', publicId: '丙午-0011', username: 'oldman', roles: ['USER'], status: 'DISABLED', createdAt: '2026-04-01' },
]

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminUsersPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.getAdminUsers.mockReset()
  h.updateAdminUser.mockReset()
  h.updateUserRoles.mockReset()
  h.getAdminUsers.mockResolvedValue({ items: users, page: 1, pageSize: 20, total: 3 })
  h.updateAdminUser.mockResolvedValue({})
  useAuthStore.setState({ user: { id: 'u-1', username: 'huachan', role: 'OWNER' } as never })
})

// zustand store 是模块级单例，跨测试文件共享：这里改了角色必须还原，
// 否则同 worker 里后跑的测试会继承「服主」身份（2026-12-04 全量跑出现过一次偶发失败）。
afterEach(() => {
  useAuthStore.setState({ user: null, token: null, isAuthenticated: false } as never)
})

describe('用户管理', () => {
  it('列出用户，并按 roles 数组显示主角色与状态', async () => {
    renderPage()
    expect(await screen.findByText('chengzi')).toBeTruthy()
    // 「服主」既出现在 OWNER 用户角色列，也出现在其他用户角色下拉的 OWNER 选项里
    expect(screen.getAllByText('服主').length).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('已禁用')).toBeTruthy()
    // 账号 ID 列给人看的是对外干支号（丙午-0007），不是内部 usr_ uuid。
    expect(screen.getByText('丙午-0007')).toBeTruthy()
    expect(screen.queryByText('u-2')).toBeNull()
    expect(h.getAdminUsers).toHaveBeenCalledWith({ page: 1, pageSize: 20 })
  })

  it('没填理由点禁用时拦下，不打接口', async () => {
    renderPage()
    await screen.findByText('chengzi')

    fireEvent.click(screen.getAllByRole('button', { name: '禁用' })[0])
    expect(await screen.findByText('先在顶部填写操作理由，审计要用。')).toBeTruthy()
    expect(h.updateAdminUser).not.toHaveBeenCalled()
  })

  it('填了理由后按 PATCH 契约禁用账号', async () => {
    renderPage()
    await screen.findByText('chengzi')

    fireEvent.change(screen.getByPlaceholderText('必填，进审计记录'), {
      target: { value: '违规发广告' },
    })
    fireEvent.click(screen.getAllByRole('button', { name: '禁用' })[0])

    await waitFor(() => expect(h.updateAdminUser).toHaveBeenCalledTimes(1))
    expect(h.updateAdminUser).toHaveBeenCalledWith('u-2', {
      status: 'DISABLED',
      reason: '违规发广告',
    })
  })

  it('已禁用的账号给的是「解禁」', async () => {
    renderPage()
    await screen.findByText('oldman')
    expect(screen.getByRole('button', { name: '解禁' })).toBeTruthy()
  })

  it('服主账号不给禁用按钮，避免动到自己', async () => {
    renderPage()
    await screen.findByText('huachan')
    // 只有两个非服主用户有禁用/解禁按钮
    expect(screen.getAllByRole('button', { name: /禁/ }).length).toBe(2)
  })

  it('管理员（非服主）看不到改角色的下拉，但能改状态', async () => {
    useAuthStore.setState({ user: { id: 'u-9', username: 'helper', role: 'ADMIN' } as never })
    renderPage()
    await screen.findByText('chengzi')

    expect(screen.queryByLabelText('修改 chengzi 的角色')).toBeNull()
    expect(screen.getAllByRole('button', { name: '禁用' }).length).toBeGreaterThan(0)
  })

  it('接口失败给可重试的错误态，不显示「暂无用户」', async () => {
    h.getAdminUsers.mockRejectedValue(new Error('boom'))
    renderPage()

    expect(await screen.findByText('用户列表取不到，请稍后再试。')).toBeTruthy()
    expect(screen.queryByText('暂无用户')).toBeNull()
  })
})
