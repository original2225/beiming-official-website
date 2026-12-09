/**
 * 带共享元素过渡的链接。
 *
 * ── 为什么不用 react-router v7 的 `<Link viewTransition>` ──
 * 实测（2026-11-30）点了 3 次，monkey-patch 计数 `document.startViewTransition`
 * 一直是 0：v7 这个属性只在 data router（createBrowserRouter + RouterProvider）
 * 下接线，我们用的是 `<BrowserRouter><Routes>`，属性被静默忽略。
 * 迁 data router 要重写全站路由，代价远大于收益，所以这里自己包一跳。
 *
 * ── 为什么要在点击时拦截，而不是监听 location 变化 ──
 * startViewTransition 要拍「旧状态」和「新状态」两张快照。监听 location 的话，
 * 快照拍的时候 React 已经把新页面渲染完了，旧状态取不到。
 * 所以必须在点击当下开 transition，再用 flushSync 逼 React 在回调里同步渲染新页面。
 */
import { flushSync } from 'react-dom'
import { Link, useNavigate } from 'react-router-dom'
import type { MouseEvent, ReactNode } from 'react'
import type { To } from 'react-router-dom'

type Props = {
  to: To
  /** 传给目标页的 state —— 详情页要靠它在新页面一挂载就有标题，共享元素才匹配得上。 */
  state?: unknown
  className?: string
  /** 跳转前的回调。列表页用它在离开前记住「点了哪篇、哪些目录是展开的」，返回时恢复。 */
  onNavigate?: () => void
  children: ReactNode
}

export function TransitionLink({ to, state, className, onNavigate, children }: Props) {
  const navigate = useNavigate()

  const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
    // 修饰键点击、中键、已经 preventDefault 的，一律交回默认行为（新标签页打开等）。
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return

    // 新标签页打开时当前页没跳走，不需要记「刚才点的是哪篇」。
    onNavigate?.()

    if (typeof document.startViewTransition !== 'function') return

    e.preventDefault()
    document.startViewTransition(() => {
      flushSync(() => {
        navigate(to, { state })
      })
    })
  }

  return (
    <Link to={to} state={state} onClick={handleClick} className={className}>
      {children}
    </Link>
  )
}
