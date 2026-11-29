/**
 * 水滴侧边栏 —— 登录后才出现，收起只显示图标，点空白处像拉抽屉一样拉出/送回。
 *
 * 2026-11-29 第二轮修改（花蝉逐条点出问题后重做）：
 * 1. **移到右侧**（原来在左），纵向长度略短于整页 —— 不再 top:50% + translate，
 *    改成 top/bottom 各留 44px 的自适应高度。
 * 2. 修三个真偏差（都用 getBoundingClientRect 量过，不是眼看）：
 *    - 头像左右 9/7 不对称 → 容器宽 64、border 1、padding 8，可用宽只剩 46，
 *      头像却写 48 → 溢出。现在头像 44，精确居中。
 *    - 首字母 H 的盒子 leftGap 是 **-4**（溢出容器）→ 原因是 `width:100%` 的 span
 *      在带 gap 的 flex 容器里被挤。改成绝对定位铺满 + grid 居中。
 *    - 图标左 10 / 右 18 偏左 4px → 收起态 item 的 padding 让图标靠左、
 *      右侧给 label 留空。收起态改成 justify-content:center、padding:0。
 * 3. **点面板外的空白也收回**（原来只能点面板内的弹性热区）。
 * 4. 点头像有反应：展开态弹出用户信息浮层（用户名 / 角色 / 快捷入口）。
 * 5. 菜单从 6 项加到 10 项，按「每天看 → 偶尔查 → 我的」排。
 *
 * ⚠ 别改回内联 style 传 CSS 变量、也别把 .is-open 拆成两条规则 —— 两者都会让
 *   宽度过渡永远到不了目标值（详见本文件 git 历史与 PROJECT_MEMORY 的坑记录）。
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  Settings, Server, Megaphone, BookOpen, Package, Users, Search, User,
  Calendar, RefreshCw, MessagesSquare, Image, Bell, LogOut, ChevronRight,
} from 'lucide-react'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { cn } from '../../utils/cn'

/**
 * 菜单项：顺序按「每天看 → 偶尔查 → 我的」排。
 * 头像单独在最上面，不在这里；放大镜固定在底部。
 */
const MENU = [
  { label: '服务器状态', to: ROUTES.SERVER_STATUS, icon: Server, hint: '在线人数与延迟' },
  { label: '公告', to: ROUTES.ANNOUNCEMENTS, icon: Megaphone, hint: '最新通知' },
  { label: '活动', to: ROUTES.ACTIVITIES, icon: Calendar, hint: '报名与日程' },
  { label: '指南', to: ROUTES.GUIDES, icon: BookOpen, hint: '玩法与规则' },
  { label: '资源', to: ROUTES.RESOURCES, icon: Package, hint: '整合包与材质' },
  { label: '素材', to: ROUTES.MATERIALS, icon: Image, hint: '精选图片素材' },
  { label: '社区', to: ROUTES.BOARDS, icon: MessagesSquare, hint: '讨论与提问' },
  { label: '成员', to: ROUTES.MEMBERS, icon: Users, hint: '成员名单' },
  { label: '更新日志', to: ROUTES.CHANGELOG, icon: RefreshCw, hint: '版本与改动' },
  { label: '通知', to: ROUTES.NOTIFICATIONS, icon: Bell, hint: '站内消息' },
  { label: '设置', to: ROUTES.PROFILE, icon: Settings, hint: '账号与偏好' },
]

/** 展开/收起时长（ms）。所有部件共用同一时长，否则中途露缝。 */
const DUR = 420

export function WaterDropSidebar() {
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [glinting, setGlinting] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { user, clearAuth } = useAuthStore()

  // 展开搜索时：等宽度长到位再 focus，否则浏览器在窄圆里滚动，看起来像跳一下。
  useEffect(() => {
    if (!searching) return undefined
    const timer = window.setTimeout(() => inputRef.current?.focus(), DUR)
    return () => window.clearTimeout(timer)
  }, [searching])

  /**
   * 点面板外的空白收回。
   *
   * 用 pointerdown 而不是 click：click 要求「按下和抬起在同一元素」，
   * 拖选文字或轻微移动就会漏掉，抽屉会显得「点不动」。
   * 只在展开态挂监听，收起态不挂 —— 否则页面任何点击都要多走一次判断。
   */
  useEffect(() => {
    if (!open && !profileOpen) return undefined
    const onPointerDown = (event: PointerEvent) => {
      if (panelRef.current && !panelRef.current.contains(event.target as Node)) {
        setOpen(false)
        setProfileOpen(false)
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [open, profileOpen])

  /**
   * 液态玻璃的跟随光斑：把指针在面板内的相对坐标写进 --bm-mx / --bm-my，
   * 由 .bm-drop::after 的 radial-gradient 画出来。
   *
   * 两个要点：
   * 1. 用 rAF 合并连续 pointermove —— 直接在事件里写 style 会让
   *    backdrop-filter 每秒重算几十次，滚动时掉帧。
   * 2. 坐标写成百分比（不是 px）：面板宽会在 64 ↔ 240 之间动画，
   *    px 会在过渡中跑偏，百分比自动跟着走，不需要重算。
   */
  useEffect(() => {
    const panel = panelRef.current
    if (!panel) return undefined
    let frame = 0
    let pendingX = 0
    let pendingY = 0

    const onMove = (event: PointerEvent) => {
      const rect = panel.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      pendingX = ((event.clientX - rect.left) / rect.width) * 100
      pendingY = ((event.clientY - rect.top) / rect.height) * 100
      if (frame) return
      frame = window.requestAnimationFrame(() => {
        frame = 0
        panel.style.setProperty('--bm-mx', `${pendingX.toFixed(2)}%`)
        panel.style.setProperty('--bm-my', `${pendingY.toFixed(2)}%`)
      })
    }
    // 用 state 而不是 classList.add：React 每次重渲染都会用 className 覆盖，
    // 直接改 classList 会在下一次 setState（比如 open 变化）时被抹掉。
    // enter 也要算一次坐标，否则光斑会先出现在 --bm-my 的初始值（顶部）再跳过去。
    const onEnter = (event: PointerEvent) => { onMove(event); setGlinting(true) }
    const onLeave = () => setGlinting(false)

    panel.addEventListener('pointermove', onMove)
    panel.addEventListener('pointerenter', onEnter)
    panel.addEventListener('pointerleave', onLeave)
    return () => {
      if (frame) window.cancelAnimationFrame(frame)
      panel.removeEventListener('pointermove', onMove)
      panel.removeEventListener('pointerenter', onEnter)
      panel.removeEventListener('pointerleave', onLeave)
    }
  }, [])

  const toggleSearch = () => {
    if (searching) setQuery('')
    setSearching(!searching)
  }

  const submitSearch = (event: React.FormEvent) => {
    event.preventDefault()
    const keyword = query.trim()
    if (!keyword) return
    navigate(`${ROUTES.BOARDS}?keyword=${encodeURIComponent(keyword)}`)
  }

  const expanded = open || searching
  const activeTo = MENU.find((item) => item.to === location.pathname)?.to
  const roleLabel = user?.role === 'OWNER' ? '服主'
    : user?.role === 'ADMIN' ? '管理员'
      : user?.role === 'HELPER' ? '协管'
        : '成员'

  const signOut = () => {
    clearAuth()
    navigate(ROUTES.HOME)
  }

  return (
    <>
      {/* 面板外的半透明遮罩：点它就收回。
          只在展开态出现，且**不挡住面板自身**（z-index 低于面板）。
          用背景色而非透明层：透明层点不动（pointer-events 已经被 body 吃掉）。 */}
      <div
        className={cn('bm-drop-scrim', expanded && 'is-visible')}
        aria-hidden="true"
        onClick={() => { setOpen(false); setProfileOpen(false) }}
      />

      <div
        ref={panelRef}
        className={cn(
          'bm-drop',
          expanded && 'is-open',
          !expanded && 'is-collapsed',
          searching && 'is-searching',
          profileOpen && 'is-profile',
          glinting && 'is-glint',
        )}
      >
        {/* 头像：收起态是圆形首字母，展开态变成长条 + 用户名；点它开用户信息浮层 */}
        <button
          type="button"
          className="bm-drop-avatar"
          onClick={() => {
            if (!expanded) { setOpen(true); return }
            setProfileOpen((value) => !value)
          }}
          aria-label={expanded ? '用户信息' : '展开侧边栏'}
          aria-expanded={expanded}
        >
          <span className="bm-drop-avatar-face">
            {user?.username ? (
              <span className="bm-drop-initial" aria-hidden>{user.username.slice(0, 1).toUpperCase()}</span>
            ) : (
              <User className="bm-drop-icon" strokeWidth={1.6} aria-hidden />
            )}
          </span>
          <span className="bm-drop-name">{user?.username ?? '用户'}</span>
          <ChevronRight className="bm-drop-chevron" strokeWidth={1.8} aria-hidden />
        </button>

        {/* 用户信息浮层：展开态点头像才出现 */}
        <div className="bm-drop-profile">
          <p className="bm-drop-profile-name">{user?.username ?? '未登录'}</p>
          <p className="bm-drop-profile-role">{roleLabel}</p>
          <div className="bm-drop-profile-links">
            <Link to={ROUTES.PROFILE} className="bm-drop-profile-link">个人档案</Link>
            <Link to={ROUTES.SECURITY} className="bm-drop-profile-link">账号安全</Link>
          </div>
          <button type="button" className="bm-drop-profile-signout" onClick={signOut}>
            <LogOut className="bm-drop-icon" strokeWidth={1.6} aria-hidden />
            退出登录
          </button>
        </div>

        {/* 弹性热区：展开态时它是菜单上方的留白，点它送回。
            收起态 flex:1 撑开，让菜单贴底、头像贴顶。 */}
        <div
          className="bm-drop-gap"
          role="button"
          tabIndex={-1}
          aria-label={expanded ? '收起侧边栏' : '展开侧边栏'}
          onClick={() => { setOpen((value) => !value); setProfileOpen(false) }}
        />

        <nav className="bm-drop-menu">
          {MENU.map(({ label, to, icon: Icon, hint }) => (
            <Link
              key={to}
              to={to}
              className={cn('bm-drop-item', activeTo === to && 'is-active')}
              title={expanded ? hint : label}
            >
              <Icon className="bm-drop-icon" strokeWidth={1.6} aria-hidden />
              <span className="bm-drop-label">{label}</span>
            </Link>
          ))}
        </nav>

        {/* 底部放大镜：收起是圆形按钮，展开变成横跨整栏的搜索框 */}
        <form className="bm-drop-search" onSubmit={submitSearch}>
          <button
            type="button"
            className="bm-drop-search-btn"
            onClick={toggleSearch}
            aria-label={searching ? '收起搜索' : '搜索'}
          >
            <Search className="bm-drop-icon" strokeWidth={1.6} aria-hidden />
          </button>
          <input
            ref={inputRef}
            className="bm-drop-search-input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索社区内容…"
            tabIndex={searching ? 0 : -1}
            aria-hidden={!searching}
          />
        </form>
      </div>
    </>
  )
}
