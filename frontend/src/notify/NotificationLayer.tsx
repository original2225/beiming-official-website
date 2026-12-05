/**
 * 全局通知层（2026-12-06）。
 *
 * 为什么挂在 App 而不是 AppShell：**首页 `/` 不走壳**（HomePage 是独立整页视差），
 * 提示层挂在壳上就会「首页永远收不到通知」。这类全局块要挂在路由出口旁边，
 * 与布局无关 —— 换壳、新加一个独立页，它都还在。
 *
 * 必须放在 BrowserRouter 之内（卡片点击要 navigate）。
 */

import { NotificationHub } from './NotificationHub'
import { useNotificationPolling } from './useNotificationPolling'

export function NotificationLayer() {
  useNotificationPolling()
  return <NotificationHub />
}
