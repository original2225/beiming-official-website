/**
 * 全局 Provider 层 — 初始化 tokenGetter，让 api client 能自动读取 token
 *
 * 关键：必须在模块加载时就注册，不能放在 useEffect 里。
 * React effect 执行顺序是「子组件先、父组件后」，子页面首个请求会早于
 * Provider 的 effect，那时 getter 还没注册，请求就不带 Authorization，
 * 后端只能回 unauthenticated。getter 内部读 zustand 实时 state，
 * 提前注册不会读到过期 token。
 */

import { useEffect, type ReactNode } from 'react'
import { useAuthStore } from '../store/authStore'
import { get, setTokenGetter, setUnauthorizedHandler } from '../api/client'
import * as ep from '../api/endpoints'
import { mapBackendUser, type BackendUserSummary } from '../api/modules/account'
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

/**
 * 启动时用 `/auth/me` 覆盖本地缓存的 user。
 *
 * <p>zustand 的 persist 会把整个 user 连同 token 一起存进 localStorage，
 * 页面加载时直接读快照、不再问后端。后果是账号侧改了任何东西（最典型的是
 * 对外编号从丙午-0014 改成丙午-0001）界面上要等下一次登录才变 ——
 * 2026-12-04 花蝉改完编号，页面还显示旧号，就是这个原因。
 *
 * <p>token 失效时这里拿 401，交给上面注册的 unauthorizedHandler 统一跳登录页。
 */
function SessionBootstrap() {
  useEffect(() => {
    const { token, setUser } = useAuthStore.getState()
    if (!token) return
    let alive = true
    // 后端给的是 roles: string[]，store 要的是 role: Role（单数），
    // 直接塞原始响应会让角色字段消失、管理员显示成「玩家」。走同一个映射函数。
    get<BackendUserSummary | { data?: BackendUserSummary }>(ep.auth.me())
      .then((payload) => {
        if (!alive || !payload) return
        const raw = (payload as { data?: BackendUserSummary }).data ?? (payload as BackendUserSummary)
        if (raw && typeof raw.username === 'string') setUser(mapBackendUser(raw))
      })
      .catch(() => {
        // 401 由 unauthorizedHandler 接管；网络抖动不该把人踢下线，静默保留旧快照
      })
    return () => {
      alive = false
    }
  }, [])
  return null
}

export function AppProviders({ children }: { children: ReactNode }) {
  // 站内右键菜单：只在带 data-ctx-scope 的内容区接管，输入框放行原生。
  return (
    <StationMenuProvider>
      <SessionBootstrap />
      {children}
    </StationMenuProvider>
  )
}