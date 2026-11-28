/**
 * 页面内容容器 — 只负责页面内容的语义标记。
 *
 * 2026-11-29 起，顶栏 / 后台侧栏 / 社区墨迹背景已上移到 AppShell（挂在路由之外），
 * 页面不再自己包壳。保留组件是为了 33 个页面不用一并改动：传进来的 children 原样输出，
 * 不再渲染任何 chrome。
 *
 * variant 只作语义标注保留，布局由 AppShell 按路径判定（/admin /ops → 侧栏版）。
 */

import type { ReactNode } from 'react'

interface PageLayoutProps {
  children: ReactNode
  /** public=公开页 | account=用户中心 | admin=后台 | ops=运维 */
  variant?: 'public' | 'account' | 'admin' | 'ops'
}

export function PageLayout({ children }: PageLayoutProps) {
  return <>{children}</>
}