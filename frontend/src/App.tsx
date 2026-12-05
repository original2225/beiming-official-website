/**
 * App 入口 — BrowserRouter + Providers + Router
 *
 * 通知层（NotificationLayer）挂在路由出口旁边而不是壳里：首页 `/` 不经过 AppShell，
 * 挂壳上会让首页永远收不到通知。见 notify/NotificationLayer.tsx 顶部那条说明。
 */

import { BrowserRouter } from 'react-router-dom'
import { AppProviders } from './app/providers'
import { AppRouter } from './app/router'
import { NotificationLayer } from './notify/NotificationLayer'

export default function App() {
  return (
    <BrowserRouter>
      <AppProviders>
        <AppRouter />
        <NotificationLayer />
      </AppProviders>
    </BrowserRouter>
  )
}
