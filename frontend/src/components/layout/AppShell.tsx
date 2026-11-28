/**
 * 应用壳 — 顶栏 / 后台侧栏 / 社区墨迹背景都在这里，挂在路由之外。
 *
 * 为什么要上移到路由外：页面各自包壳时，切页 = 旧页整体销毁 + 新页整体挂载，
 * 连顶栏和背景一起重建，观感是「整页闪一下」。壳脱离路由后，切页只换 <main> 里的内容，
 * 顶栏坐标全程恒定。
 *
 * 判据（不靠眼睛）：切换期间采样 PublicNav 的 getBoundingClientRect().x/width，
 * 只要变过一次，就是壳被重建了 —— 那时该查挂载位置，不是调动画时长。
 */

import { Outlet, useLocation } from 'react-router-dom'
import { PublicNav } from './PublicNav'
import { AdminSidebar } from './AdminSidebar'
import { InkWashBg } from '../community/InkWashBg'
import { cn } from '../../utils/cn'

/** 走后台侧栏布局的路由前缀（admin 与 ops 共用同一套壳） */
const STAFF_PREFIXES = ['/admin', '/ops']

function isStaffPath(pathname: string) {
  return STAFF_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

/**
 * 内容区换场。
 *
 * key 取 pathname：同路径只有 query 变化时不重挂（筛选/翻页不该当成换页）。
 *
 * 这一版只做入场（新内容立刻在位、从 0.55 透明度上浮），不做出场——出场需要延迟卸载，
 * 要自己写状态机；而「离场短于入场」的价值主要在消除空白帧，纯入场本来就没有空白帧。
 * 入场起点不从 opacity: 0 起（0 起会让顶栏下方先空一下，比没有动画更刺眼）。
 */
function ShellContent() {
  const { pathname } = useLocation()
  return (
    <div key={pathname} className="content-swap">
      <Outlet />
    </div>
  )
}

export function AppShell() {
  const { pathname } = useLocation()
  const staff = isStaffPath(pathname)
  const community = pathname.startsWith('/community')

  if (staff) {
    return (
      <div className="min-h-screen bg-surface-dark flex flex-col">
        <PublicNav />
        <div className="flex flex-1 min-h-0">
          <AdminSidebar />
          <main className="flex-1 p-4 overflow-auto">
            <ShellContent />
          </main>
        </div>
      </div>
    )
  }

  return (
    <div className={cn('min-h-screen bg-surface-dark flex flex-col', community && 'community-light')}>
      {community && <InkWashBg />}
      <PublicNav />
      <main className="flex-1 max-w-7xl mx-auto w-full p-4 relative z-10">
        <ShellContent />
      </main>
    </div>
  )
}