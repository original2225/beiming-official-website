/**
 * 公开页顶部导航
 */

import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { getMyProfile, logout as logoutApi } from '../../api/modules/account'
import { AuthBook } from '../auth/AuthBook'
import { cn } from '../../utils/cn'

/**
 * 一级导航收到 5 项（花蝉 2026-11-30 选「布局 A」：叙事型骨架，导航不许堆成目录）。
 *
 * 原来 11 项平铺，玩家第一眼看到的是「公告/指南/资源/状态/成员/素材/活动/日历/更新/社区」——
 * 全是目录名，没有一句在说「这里是什么、我该怎么进来」。现在按「玩家会问的问题」分组：
 * 怎么进（入服）→ 跟谁玩（社区）→ 有什么新东西（内容）→ 拿什么（资源）。
 * 路由一个没删，只是不再全都摊在第一层。
 */
const NAV_GROUPS: { label: string; to?: string; items?: { label: string; to: string }[] }[] = [
  { label: '首页', to: ROUTES.HOME },
  {
    label: '入服',
    items: [
      { label: '服务器状态', to: ROUTES.SERVER_STATUS },
      { label: '新手指南', to: ROUTES.GUIDES },
    ],
  },
  {
    label: '社区',
    items: [
      { label: '社区板块', to: ROUTES.BOARDS },
      { label: '成员名录', to: ROUTES.MEMBERS },
    ],
  },
  {
    label: '内容',
    items: [
      { label: '公告', to: ROUTES.ANNOUNCEMENTS },
      { label: '更新日志', to: ROUTES.CHANGELOG },
      { label: '活动', to: ROUTES.ACTIVITIES },
      { label: '日历', to: ROUTES.CALENDAR },
    ],
  },
  {
    label: '资源',
    items: [
      { label: '资源下载', to: ROUTES.RESOURCES },
      { label: '素材库', to: ROUTES.MATERIALS },
    ],
  },
]

/** 账户下拉里显示的身份中文名。枚举四档，界面别直接露英文。 */
const ROLE_LABEL: Record<string, string> = {
  OWNER: '服主',
  ADMIN: '管理员',
  HELPER: '协助者',
  USER: '玩家',
}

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
export function PublicNav({ variant = 'solid', sticky = false }: {
  variant?: 'solid' | 'overlay'
  /**
   * 登录后的页面上「跟着滚」的顶栏（2026-12-02 花蝉：登录态滚动时顶栏滚走了，
   * 未登录首页是固定的，两边不一致）。用 sticky 而不是 fixed：顶栏仍在文档流里，
   * 内容自然让位、不用给 <main> 补 padding，滚到顶就黏住。
   */
  sticky?: boolean
} = {}) {
  const location = useLocation()
  const navigate = useNavigate()
  const { isAuthenticated, user, clearAuth } = useAuthStore()
  // 登录 / 注册是同一本活页册子的两页（花蝉 2026-11-28 定的）
  /** 当前用「点击」展开的分组名：hover 归 CSS，点击归这里 —— 只靠 hover 触屏和手抖都点不开。 */
  const [openGroup, setOpenGroup] = useState<string | null>(null)
  const [authOpen, setAuthOpen] = useState(false)
  const [authPage, setAuthPage] = useState<'login' | 'register'>('login')
  /** 顶栏头像。/auth/me 不带 avatarUrl，只能从 /profile/me 取一次 —— 取回来之前仍显示首字母。 */
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  /** 账户下拉里要显示昵称，同样取自 /profile/me；取不到就退回 username。 */
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [menuOpen, setMenuOpen] = useState(false)

  useEffect(() => {
    if (!isAuthenticated) { setAvatarUrl(null); setDisplayName(null); setMenuOpen(false); return undefined }
    let alive = true
    const load = () => {
      getMyProfile()
        .then((profile) => {
          if (!alive) return
          setAvatarUrl(profile.avatarUrl ?? null)
          setDisplayName(profile.displayName ?? null)
        })
        .catch(() => { /* 无档案或接口异常时退回首字母，不挡导航 */ })
    }
    load()
    // 档案页换完头像要立刻反映到顶栏，否则用户以为没传上（2026-12-01 就是这么被误判的）。
    window.addEventListener('beiming:avatar-updated', load)
    return () => {
      alive = false
      window.removeEventListener('beiming:avatar-updated', load)
    }
  }, [isAuthenticated])

  // 点导航以外的地方就收起分组下拉，否则点开后会一直挂着。
  useEffect(() => {
    if (!openGroup) return undefined
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (target?.closest?.('.bm-nav-links')) return
      setOpenGroup(null)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [openGroup])

  const openLogin = () => { setAuthPage('login'); setAuthOpen(true) }

  // 账户下拉：点面板以外的任何地方都收起，否则展开后会一直挂在那儿挡导航。
  useEffect(() => {
    if (!menuOpen) return undefined
    const onDown = (event: PointerEvent) => {
      const target = event.target as Element | null
      if (target?.closest?.('.bm-account-menu')) return
      setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    return () => document.removeEventListener('pointerdown', onDown)
  }, [menuOpen])

  /**
   * 退出登录。后端失败也要清本地态——会话本来就过期时
   * /auth/logout 会报错，不清的话按钮看着像没反应。
   */
  const handleLogout = async () => {
    setMenuOpen(false)
    try {
      await logoutApi()
    } catch {
      /* 忽略：本地清态才是这一步的目的 */
    }
    clearAuth()
    navigate(ROUTES.HOME)
  }

  /** 切换账号 = 先登出，再把登录册子翻到登录页。 */
  const handleSwitchAccount = async () => {
    setMenuOpen(false)
    try {
      await logoutApi()
    } catch {
      /* 同上 */
    }
    clearAuth()
    setAuthPage('login')
    setAuthOpen(true)
  }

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
          // 2026-12-01 花蝉：原来 56px 高、纯色块、右侧一个裸用户名，像后台调试条不像官网。
          // 加高到 72px，背景改成半透明 + 毛玻璃，底部一道极淡的分隔线。
          //
          // ⚠ `relative z-40` 不能省：`backdrop-blur-xl` 会让 nav 自己成为层叠上下文，
          // 而 nav 本身 z-index 是 auto。下拉面板在 nav 内部写着 z-50，也只能跟 nav 一起
          // 呆在根层叠的 auto 档 —— 正文 <main> 在 DOM 里排在后面，就把面板整片盖住了。
          // 真实鼠标点「资源 → 资源下载」时命中的是 main，导航根本不触发，表现为「按钮点不了」
          // （2026-12-02 实测 elementFromPoint 返回 MAIN）。overlay 变体自带 fixed z-50 才没这问题。
          'bm-nav bg-ink-900/75 backdrop-blur-xl border-b border-ink/10',
          // position 只能有一个来源：三个变体互斥，别叠着写（同属性后写的类不一定赢）
          variant === 'overlay'
            ? 'fixed top-0 left-0 right-0 z-50 bm-nav-overlay'
            : sticky
              ? 'sticky top-0 z-40'
              : 'relative z-40',
        )}
      >
        {/* h-14 + overflow-x-auto：11 个导航项在 768–900px 视口下会被挤到「一个字一行」，
            导致顶栏从 56px 撑到 130px、每个项还只剩 49px 宽（实测）。
            改成不换行 + 允许横向滚动：宁可让窄屏横向滑，也不要把中文竖着排。 */}
        <div className="max-w-7xl mx-auto px-6 flex items-center justify-between h-[72px] bm-nav-inner">
          {/* 品牌区：用和首屏大标题同一套书法字，右侧配一行小字英文 —— 顶栏和中央标题气质才对得上。 */}
          <Link to={ROUTES.HOME} className="flex items-baseline gap-3 shrink-0 whitespace-nowrap group">
            <span className="font-calligraphy text-2xl text-text-primary tracking-[0.22em] group-hover:text-ochre transition-colors">
              北冥
            </span>
            <span className="hidden lg:inline text-[10px] tracking-[0.34em] uppercase text-text-muted">
              Beiming
            </span>
          </Link>

          <div className="flex items-center gap-1 bm-nav-links">
            {NAV_GROUPS.map((group) => {
              if (group.to) {
                const active = isActive(group.to)
                return (
                  <Link
                    key={group.label}
                    to={group.to}
                    className={`relative shrink-0 whitespace-nowrap rounded-sm px-3.5 py-2 text-sm transition-colors
                      focus:outline-none focus-visible:ring-1 focus-visible:ring-ochre/60
                      ${active ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}
                  >
                    {group.label}
                    {active && (
                      <span className="absolute left-3.5 right-3.5 -bottom-0.5 h-[2px] rounded-full bg-ink" />
                    )}
                  </Link>
                )
              }

              const active = group.items!.some((i) => isActive(i.to))
              return (
                // 悬停和点击都走 openGroup 一个状态源。之前悬停归 CSS(:group-hover)、点击归 React，
                // 两条通道各管一半：悬停 A 再点 B 会两个面板同时开着，触屏点完也收不干净
                // （2026-12-01 花蝉报「顶部栏悬停的时候未能正常交互」）。
                // pt-2 留给指针过渡，鼠标往下挪的瞬间不至于出界。
                <div
                  key={group.label}
                  className="relative shrink-0"
                  onPointerEnter={() => setOpenGroup(group.label)}
                  onPointerLeave={() => setOpenGroup((current) => (current === group.label ? null : current))}
                >
                  <button
                    type="button"
                    /* 点击只负责「打开」，不做 toggle。
                       真实鼠标必然先 hover 再按下：hover 已经通过 onPointerEnter 展开了，
                       这里再 toggle 就会把它关掉 —— 用户看到的是「下拉闪一下就没了 / 点了没反应」
                       （2026-12-01 花蝉连报两次「按钮点不了」就是这个）。
                       关闭走两条路：鼠标移出整组、或点页面别处。触屏没有 hover，点一下打开、点别处关。 */
                    onClick={() => setOpenGroup(group.label)}
                    onFocus={() => setOpenGroup(group.label)}
                    aria-expanded={openGroup === group.label}
                    aria-haspopup="true"
                    className={`relative whitespace-nowrap rounded-sm px-3.5 py-2 text-sm transition-colors
                      focus:outline-none focus-visible:ring-1 focus-visible:ring-ochre/60
                      ${active || openGroup === group.label ? 'text-text-primary' : 'text-text-secondary hover:text-text-primary'}`}
                  >
                    {group.label}
                    {active && (
                      <span className="absolute left-3.5 right-3.5 -bottom-0.5 h-[2px] rounded-full bg-ink" />
                    )}
                  </button>
                  <div
                    className={`bm-nav-drop absolute left-0 top-full pt-2 z-50 ${
                      openGroup === group.label ? 'block' : 'hidden'
                    }`}
                  >
                    <div className="min-w-[9.5rem] panel-ink p-1.5 shadow-lg">
                      {group.items!.map((item) => (
                        <Link
                          key={item.to}
                          to={item.to}
                          onClick={() => setOpenGroup(null)}
                          className={`block whitespace-nowrap px-3 py-1.5 text-sm rounded-md transition-colors
                            ${isActive(item.to)
                              ? 'text-ochre bg-ink-700/40'
                              : 'text-text-secondary hover:text-text-primary hover:bg-ink-700/30'
                            }`}
                        >
                          {item.label}
                        </Link>
                      ))}
                    </div>
                  </div>
                </div>
              )
            })}

            {/* 账户区：一个主 CTA + 一个账户胶囊。
                原来右侧就一个橙色裸字「huachan」，既不像按钮也不像入口，看着像调试信息。 */}
            <div className="bm-nav-divider ml-5 pl-5 border-l border-ink/10 flex items-center gap-3">
              <Link
                to={ROUTES.SERVER_STATUS}
                className="hidden md:inline-flex items-center h-9 px-4 rounded-full
                  border border-ochre/45 text-ochre text-xs font-medium tracking-wide
                  hover:bg-ochre/10 hover:border-ochre/75 transition-colors"
              >
                进入服务器
              </Link>

              {isAuthenticated ? (
                // 点头像不再直接跳个人页：先出账户下拉，信息一眼看全，
                // 想改资料再点进去。花蝉 2026-12-01 提的。
                <div className="relative bm-account-menu">
                  <button
                    type="button"
                    onClick={() => setMenuOpen((v) => !v)}
                    aria-haspopup="menu"
                    aria-expanded={menuOpen}
                    className="flex items-center gap-2 h-9 pl-1 pr-2.5 rounded-full
                      hover:bg-ink/10 transition-colors"
                  >
                    {avatarUrl ? (
                      <img
                        src={avatarUrl}
                        alt=""
                        className="h-7 w-7 rounded-full border border-ink/10 object-cover"
                      />
                    ) : (
                      <span className="h-7 w-7 rounded-full bg-ink-700 text-text-primary text-[11px] flex items-center justify-center">
                        {(user?.username ?? '?').slice(0, 1).toUpperCase()}
                      </span>
                    )}
                    <span className="text-xs text-text-secondary max-w-[7rem] truncate">
                      {user?.username ?? '用户中心'}
                    </span>
                    <svg
                      width="10"
                      height="10"
                      viewBox="0 0 12 12"
                      className={cn('text-text-muted shrink-0 transition-transform', menuOpen && 'rotate-180')}
                      aria-hidden="true"
                    >
                      <path d="M2 4.5 6 8.5 10 4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </button>

                  {menuOpen && (
                    <div
                      role="menu"
                      className="bm-account-panel absolute right-0 top-full mt-2 w-[19rem] rounded-xl z-50 overflow-hidden
                        panel-ink shadow-2xl border border-ink/15"
                    >
                      <div className="flex items-center gap-3 px-4 py-3.5 border-b border-ink/10">
                        {avatarUrl ? (
                          <img src={avatarUrl} alt="" className="h-10 w-10 rounded-full border border-ink/10 object-cover" />
                        ) : (
                          <span className="h-10 w-10 rounded-full bg-ink-700 text-text-primary text-sm flex items-center justify-center">
                            {(user?.username ?? '?').slice(0, 1).toUpperCase()}
                          </span>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm text-text-primary truncate">{displayName || user?.username}</p>
                          <p className="text-[11px] text-text-muted truncate">@{user?.username}</p>
                        </div>
                      </div>

                      <dl className="px-4 py-3 space-y-2 text-[11px] leading-5">
                        <div className="flex gap-3">
                          <dt className="w-9 shrink-0 text-text-muted">ID</dt>
                          <dd
                            className="flex-1 min-w-0 font-mono text-text-secondary truncate select-all"
                            title={user?.userId}
                          >
                            {user?.userId}
                          </dd>
                        </div>
                        <div className="flex gap-3">
                          <dt className="w-9 shrink-0 text-text-muted">邮箱</dt>
                          <dd className="flex-1 min-w-0 text-text-secondary truncate select-all">
                            {user?.email ? (
                              <>
                                {user.email}
                                <span className={user.emailVerified ? 'ml-1 text-[10px] text-emerald-400' : 'ml-1 text-[10px] text-ochre/80'}>
                                  {user.emailVerified ? '已验证' : '未验证'}
                                </span>
                              </>
                            ) : (
                              <span className="text-text-muted">未绑定</span>
                            )}
                          </dd>
                        </div>
                        <div className="flex gap-3">
                          <dt className="w-9 shrink-0 text-text-muted">身份</dt>
                          <dd className="flex-1 text-ochre">{ROLE_LABEL[user?.role ?? 'USER'] ?? '玩家'}</dd>
                        </div>
                      </dl>

                      <div className="border-t border-ink/10 py-1">
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => { setMenuOpen(false); navigate(ROUTES.PROFILE) }}
                          className="w-full text-left px-4 py-2 text-xs text-text-secondary
                            hover:bg-ink/10 hover:text-text-primary transition-colors"
                        >
                          修改个人信息
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleLogout}
                          className="w-full text-left px-4 py-2 text-xs text-text-secondary
                            hover:bg-ink/10 hover:text-text-primary transition-colors"
                        >
                          退出登录
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={handleSwitchAccount}
                          className="w-full text-left px-4 py-2 text-xs text-text-secondary
                            hover:bg-ink/10 hover:text-text-primary transition-colors"
                        >
                          切换账号
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <button
                  onClick={openLogin}
                  className="h-9 px-4 rounded-md border border-ink/20 text-xs text-text-primary
                    hover:border-ochre hover:text-ochre transition-colors"
                >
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
