/**
 * 公开页顶部导航
 */

import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { AuthBook } from '../auth/AuthBook'
import { cn } from '../../utils/cn'

const NAV_ITEMS = [
  { label: '首页', to: ROUTES.HOME },
  { label: '公告', to: ROUTES.ANNOUNCEMENTS },
  { label: '指南', to: ROUTES.GUIDES },
  { label: '资源', to: ROUTES.RESOURCES },
  { label: '状态', to: ROUTES.SERVER_STATUS },
  { label: '成员', to: ROUTES.MEMBERS },
  { label: '素材', to: ROUTES.MATERIALS },
  { label: '活动', to: ROUTES.ACTIVITIES },
  { label: '日历', to: ROUTES.CALENDAR },
  { label: '更新', to: ROUTES.CHANGELOG },
  { label: '社区', to: ROUTES.BOARDS },
]

/**
 * @param variant solid   —— 普通文档流顶栏（其他页用，下面的内容自然让位）
 * @param variant overlay —— 悬浮在全屏视觉之上（首页 hero 用）：
 *                           fixed + 半透明 + 毛玻璃，不占文档流高度
 *
 * 为什么要这个变体：首页是无壳分支（自带整屏视差，不走 AppShell），
 * 但它原来的顶栏只有 `#status` 这类**页内锚点**，登录后想离开首页
 * 唯一出口是点自己的名字。给首页一个「完整路由 + 悬浮」的顶栏，
 * 就不必为了导航把自己塞进 AppShell（那会把 hero 的整屏打散）。
 */
export function PublicNav({ variant = 'solid' }: { variant?: 'solid' | 'overlay' } = {}) {
  const location = useLocation()
  const { isAuthenticated, user } = useAuthStore()
  // 登录 / 注册是同一本活页册子的两页（花蝉 2026-11-28 定的）
  const [authOpen, setAuthOpen] = useState(false)
  const [authPage, setAuthPage] = useState<'login' | 'register'>('login')

  const openLogin = () => { setAuthPage('login'); setAuthOpen(true) }

  const isActive = (to: string) => {
    if (location.pathname === to) return true
    if (to === ROUTES.BOARDS && location.pathname.startsWith('/community')) return true
    return false
  }

  return (
    <>
      {/* bm-nav：给浅色主题留一个抓手（.paper-light .bm-nav 会把背景换成半透明米白）。
          不直接写主题类，是因为顶栏自己也该有两种皮肤，不该被外层全权决定。 */}
      <nav
        className={cn(
          'bm-nav bg-surface border-b border-ink-600/30',
          variant === 'overlay' && 'fixed top-0 left-0 right-0 z-50 bm-nav-overlay',
        )}
      >
        {/* h-14 + overflow-x-auto：11 个导航项在 768–900px 视口下会被挤到「一个字一行」，
            导致顶栏从 56px 撑到 130px、每个项还只剩 49px 宽（实测）。
            改成不换行 + 允许横向滚动：宁可让窄屏横向滑，也不要把中文竖着排。 */}
        <div className="max-w-7xl mx-auto px-4 flex items-center justify-between h-14 bm-nav-inner">
          <Link to={ROUTES.HOME} className="font-display text-indigo text-xl tracking-wider shrink-0 whitespace-nowrap">
            北冥
          </Link>

          <div className="flex items-center gap-1 bm-nav-links">
            {NAV_ITEMS.map((item) => {
              const active = isActive(item.to)
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={`shrink-0 whitespace-nowrap px-2.5 py-1 text-sm transition-colors rounded-md
                    ${active
                      ? 'text-ochre border-b-2 border-indigo'
                      : 'text-text-secondary hover:text-text-primary'
                    }`}
                >
                  {item.label}
                </Link>
              )
            })}

            <div className="bm-nav-divider ml-3 pl-3 border-l border-ink-600/30">
              {isAuthenticated ? (
                <Link to={ROUTES.PROFILE} className="px-3 py-1 text-sm text-ochre hover:text-indigo">
                  {user?.username ?? '用户中心'}
                </Link>
              ) : (
                <button onClick={openLogin} className="px-3 py-1 text-sm text-indigo hover:text-ochre">
                  登录
                </button>
              )}
            </div>
          </div>
        </div>
      </nav>

      <AuthBook
        open={authOpen}
        page={authPage}
        onClose={() => setAuthOpen(false)}
        onSwitchToPage={setAuthPage}
      />
    </>
  )
}
