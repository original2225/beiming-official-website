/**
 * 全局 Provider 层 — 初始化 tokenGetter，让 api client 能自动读取 token
 *
 * 关键：必须在模块加载时就注册，不能放在 useEffect 里。
 * React effect 执行顺序是「子组件先、父组件后」，子页面首个请求会早于
 * Provider 的 effect，那时 getter 还没注册，请求就不带 Authorization，
 * 后端只能回 unauthenticated。getter 内部读 zustand 实时 state，
 * 提前注册不会读到过期 token。
 */

import type { ReactNode } from 'react'
import { useAuthStore } from '../store/authStore'
import { setTokenGetter, setUnauthorizedHandler } from '../api/client'
import { StationMenuProvider } from '../components/context-menu/StationMenu'

setTokenGetter(() => useAuthStore.getState().token)

/**
 * 会话过期后把人送回登录页。
 *
 * <p>后端会话 7 天（花蝉 2026-12-01 定；原先是 2 小时）。过期后所有接口回 401/41001，
 * 前端过去只把持久化的 user 留在页面上，顶栏照样显示用户名和首字母，用户以为还登录着，
 * 点上传头像只会得到「失败」——2026-12-01「头像不能上传」的真因就在这里。
 */
setUnauthorizedHandler(() => {
  const { token, clearAuth } = useAuthStore.getState()
  if (!token) return
  clearAuth()
  const here = window.location.pathname + window.location.search
  if (!here.startsWith('/login')) {
    window.location.assign(`/login?next=${encodeURIComponent(here)}`)
  }
})

export function AppProviders({ children }: { children: ReactNode }) {
  // 站内右键菜单：只在带 data-ctx-scope 的内容区接管，输入框放行原生。
  return <StationMenuProvider>{children}</StationMenuProvider>
}