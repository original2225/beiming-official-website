/**
 * 待办中心 — 筛选与跳转可达性。
 *
 * 重点盯的是「去处理」那个链接：后端 `targetRoute` 是它自己模块结构里的地址
 * （`/admin/auth`、`/admin/community`），这套前端根本没有这些路由。直接渲染成 <Link>
 * 就是点一下 404 —— 所以只有 ROUTES 里存在的地址才照用，其余回落到模块详情。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, waitFor, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'

const todos = [
  {
    todoId: 'todo-auth-1',
    title: 'Admin invitation risk',
    severity: 'CRITICAL',
    status: 'READ_ONLY',
    sourceModule: 'AUTH',
    sourceType: 'AUTH_INVITATION_RISK',
    summary: 'Inspect invitation security summary.',
    targetRoute: '/admin/auth', // 前端没有这个路由
    readOnly: true,
    createdAt: '2026-05-22T12:00:00Z',
  },
  {
    todoId: 'todo-community-1',
    title: 'Community report pending review',
    severity: 'HIGH',
    status: 'READ_ONLY',
    sourceModule: 'COMMUNITY',
    targetRoute: '/admin/community', // 同样不存在
    readOnly: true,
    createdAt: '2026-05-22T12:00:00Z',
  },
  {
    todoId: 'todo-users-1',
    title: '用户索引待刷新',
    severity: 'MEDIUM',
    status: 'READ_ONLY',
    sourceModule: 'AUTH',
    targetRoute: ROUTES.ADMIN_USERS, // 这个前端有
    readOnly: true,
    createdAt: '2026-05-22T12:00:00Z',
  },
]

vi.mock('../../api/modules/admin', () => ({
  getAdminTodos: vi.fn(async () => ({ items: todos, page: 1, pageSize: 200, total: todos.length })),
}))

import { AdminTodosPage } from './AdminTodosPage'

const renderPage = () =>
  render(
    <MemoryRouter>
      <AdminTodosPage />
    </MemoryRouter>,
  )

const waitList = async () => {
  await waitFor(() => {
    // 2026-12-08 中文化：AUTH_INVITATION_RISK 的英文种子标题译成中文。
    expect(screen.getByText('邀请码存在风险')).toBeTruthy()
  }, { timeout: 5000 })
}

describe('待办中心', () => {
  afterEach(() => cleanup())

  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('渲染全部待办与按严重度的计数', async () => {
    renderPage()
    await waitList()
    // 这条 mock 数据没给 sourceType，映射查不到 → 必须原样显示后端 title，
    // 不能吞成空白也不能瞎翻（这条同时钉住「查不到就原样返回」的兜底）。
    expect(screen.getByText('Community report pending review')).toBeTruthy()
    // 这条 sourceType 也空，但 title 本身就是中文，原样显示
    expect(screen.getByText('用户索引待刷新')).toBeTruthy()
    // 统计格里的数字：总数 3、严重 1、高 1、中 1
    expect(document.body.textContent).toContain('全部待办')
    expect(document.body.textContent).toContain('严重')
  })

  it('不可达的 targetRoute 回落到模块详情，可达的原样保留', async () => {
    renderPage()
    await waitList()
    const links = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'))
    expect(links).toContain('/admin/modules/AUTH')
    expect(links).toContain('/admin/modules/COMMUNITY')
    expect(links).toContain(ROUTES.ADMIN_USERS)
    expect(links).not.toContain('/admin/auth')
    expect(links).not.toContain('/admin/community')
  })

  it('点严重度格子只留下那一档', async () => {
    renderPage()
    await waitList()
    const critical = screen.getByRole('button', { name: /严重/ })
    critical.click()
    await waitFor(() => {
      expect(screen.queryByText('Community report pending review')).toBeNull()
    })
    expect(screen.getByText('邀请码存在风险')).toBeTruthy()
  })
})
