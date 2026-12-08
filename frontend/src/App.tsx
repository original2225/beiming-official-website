/**
 * App 入口 — BrowserRouter + Providers + Router
 *
 * 通知层（NotificationLayer）挂在路由出口旁边而不是壳里：首页 `/` 不经过 AppShell，
 * 挂壳上会让首页永远收不到通知。
 *
 * ScrollRestoration 必须在 BrowserRouter 里面（要用 useLocation / useNavigationType），
 * 又不能在 AppRouter 里面（它要在页面渲染前恢复滚动位置）。
 */

import { BrowserRouter } from 'react-router-dom'
import { AppProviders } from './app/providers'
import { AppRouter } from './app/router'
import { ScrollRestoration } from './app/ScrollRestoration'
import { NotificationLayer } from './notify/NotificationLayer'

export default function App() {
  return (
    <BrowserRouter>
      <AppProviders>
        <ScrollRestoration />
        <AppRouter />
        <NotificationLayer />
      </AppProviders>
    </BrowserRouter>
  )
}
