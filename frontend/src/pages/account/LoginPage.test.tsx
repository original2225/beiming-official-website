/**
 * 登录页测试（隔离 AuthBook，只测 LoginPage 自身的重定向逻辑）：
 *   - 未登录：渲染 AuthBook（用桩代替），停在登录页
 *   - 已登录访问 /login：useEffect 触发 navigate 回来源页（默认首页）
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, waitFor } from '@testing-library/react'
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom'

// AuthBook 是复杂组件，用桩隔离，专注测 LoginPage 的重定向
vi.mock('../../components/auth/AuthBook', () => ({
  AuthBook: ({ open }: { open: boolean }) => (open ? <div data-testid="auth-book">登录册</div> : null),
}))

import { useAuthStore } from '../../store/authStore'
import { LoginPage } from './LoginPage'

/** 记录 navigate 落到哪，用来断言重定向 */
function Landing() {
  const loc = useLocation()
  return <div data-testid="landing">{loc.pathname}</div>
}

function renderApp(initial = '/login') {
  return render(
    <MemoryRouter initialEntries={[initial]}>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/" element={<Landing />} />
        <Route path="/community" element={<Landing />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('LoginPage 登录页', () => {
  beforeEach(() => {
    cleanup()
    useAuthStore.setState({ user: null, token: null, isAuthenticated: false })
  })

  it('未登录时渲染登录册', () => {
    renderApp()
    expect(screen.getByTestId('auth-book')).toBeInTheDocument()
  })

  it('已登录访问 /login 自动重定向到来源页（默认首页）', async () => {
    useAuthStore.setState({
      token: 't',
      user: { userId: 'u', role: 'USER', username: 'x' } as never,
      isAuthenticated: true,
    })
    renderApp()
    await waitFor(() => expect(screen.getByTestId('landing')).toHaveTextContent('/'))
  })
})
