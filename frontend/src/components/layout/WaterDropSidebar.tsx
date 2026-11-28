/**
 * 水滴侧边栏 —— 登录后才出现的左侧竖栏，收起只显示图标，点空白区域像拉抽屉一样拉出/送回。
 *
 * 设计取舍（2026-11-29 定）：
 * - 覆盖式（A 版），不推挤内容。该站是内容浏览型，弹窗/翻页/卡片全浮在背景上，
 *   覆盖式与这套视觉语言一致；推挤式会在公告列表和资源网格上挤变形。
 * - **一套 DOM，各部件原位变形**，绝不用两块互斥 DOM 各挂 transition：
 *   那样离场块先消失、进场块晚开始，中间必露白（beiming-drive 右侧栏踩过）。
 * - 展开区不用条件渲染，靠 width / flex-basis / max-height / opacity 一起过渡；
 *   任何部件都不写 display:none，否则跟不上过渡。
 * - 收回态只显示图标：文字用「flex-basis 0 / opacity 0 / overflow hidden」隐藏，
 *   保留在 DOM 里，才能跟着宽度一起长出来。
 *
 * 「更符合物理规律、稍慢一点」的落点：
 * - 时长 420ms（比常规 340ms 慢），缓动 cubic-bezier(.34,.78,.24,1) ——
 *   前段快、后段慢收，展开像被吸过去再停住。
 * - 展开收尾给 1.5% 的轻微过冲（scale 1.006）再回正，模拟弹性；不用弹簧库，
 *   避免与 width 过渡不同步。
 */

import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Settings, Server, Megaphone, BookOpen, Package, Users, Search, User } from 'lucide-react'
import { ROUTES } from '../../constants/routes'
import { useAuthStore } from '../../store/authStore'
import { cn } from '../../utils/cn'

/** 菜单项：顺序按「每天最常看 → 偶尔查」排。头像单独在最上面，不在这里。 */
const MENU = [
  { label: '服务器状态', to: ROUTES.SERVER_STATUS, icon: Server },
  { label: '公告', to: ROUTES.ANNOUNCEMENTS, icon: Megaphone },
  { label: '指南', to: ROUTES.GUIDES, icon: BookOpen },
  { label: '资源', to: ROUTES.RESOURCES, icon: Package },
  { label: '成员', to: ROUTES.MEMBERS, icon: Users },
  { label: '设置', to: ROUTES.PROFILE, icon: Settings },
]

/**
 * 展开/收起时长（ms）。所有部件共用同一时长，否则中途露缝。
 *
 * ⚠ 时长与缓动只写在这一个常量 + CSS 里，**不要通过内联 style 传 CSS 变量**：
 * React 每次渲染都会新建 style 对象、重设变量，transition 会因此反复重启，
 * 宽度永远长不到目标值（实测：is-open 挂着、width 过渡 running，宽度却恒为 64px）。
 */
const DUR = 420

export function WaterDropSidebar() {
  const [open, setOpen] = useState(false)
  const [searching, setSearching] = useState(false)
  const [query, setQuery] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuthStore()

  // 展开搜索时：等宽度长到位再 focus，否则浏览器在窄圆里滚动，看起来像跳一下。
  useEffect(() => {
    if (!searching) return undefined
    const timer = window.setTimeout(() => inputRef.current?.focus(), DUR)
    return () => window.clearTimeout(timer)
  }, [searching])

  /** 收起搜索时一并清空关键词 —— 在事件里做，不放进 effect（effect 里 setState 被 lint 拦）。 */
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
  const activeLabel = MENU.find((item) => item.to === location.pathname)?.label

  return (
    <div
      className={cn(
        'bm-drop',
        expanded && 'is-open',
        !expanded && 'is-collapsed',
        searching && 'is-searching',
      )}
    >
      {/* 头像：收起 44px、展开 48px，始终比其它图标大一圈；点它是展开抽屉 */}
      <button
        type="button"
        className="bm-drop-avatar"
        onClick={() => { if (!expanded) setOpen(true) }}
        aria-label={expanded ? '用户头像' : '展开侧边栏'}
        tabIndex={expanded ? -1 : 0}
      >
        {/* 后端 CurrentUser 没有头像字段，用用户名首字做头像，比空图标有身份感 */}
        {user?.username ? (
          <span className="bm-drop-initial" aria-hidden>{user.username.slice(0, 1).toUpperCase()}</span>
        ) : (
          <User className="w-[58%] h-[58%]" strokeWidth={1.6} aria-hidden />
        )}
        <span className="bm-drop-name">{user?.username ?? '用户'}</span>
      </button>

      {/* 弹性空白热区：点它拉出/送回。flex:1 必须挂在直接子元素上，
          套进下面 nav 里会缩成一条，点不中。 */}
      <div
        className="bm-drop-gap"
        role="button"
        tabIndex={-1}
        aria-label={expanded ? '收起侧边栏' : '展开侧边栏'}
        onClick={() => setOpen((value) => !value)}
      />

      <nav className="bm-drop-menu">
        {MENU.map(({ label, to, icon: Icon }) => (
          <Link
            key={to}
            to={to}
            className={cn('bm-drop-item', activeLabel === label && 'is-active')}
            title={label}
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
  )
}
