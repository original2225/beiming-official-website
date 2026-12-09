/**
 * 滚动位置恢复。
 *
 * 2026-12-08 实测出来的问题：在 `/guides` 滚到 1800px 点开一条，看完按浏览器返回，
 * 落回来时 `scrollY` 是 135 —— 位置丢了，36 条列表得重新往下找。
 *
 * 这不是 reveal 的 bug，是 SPA 路由的默认行为：`BrowserRouter` 不接管滚动，
 * 浏览器只在整页导航时才有自己的恢复逻辑。所以要自己记。
 *
 * 五个设计选择，每一个都是踩过坑才定下来的：
 *
 * 1. **按 `location.key` 记，不按 pathname。** 同一个路径可能在历史栈里出现两次
 *    （列表 → 详情 → 返回 → 又点进另一条），按路径记会串位置。
 * 2. **只在 POP（浏览器前进/后退）时恢复，PUSH/REPLACE 一律回顶。**
 *    点顶栏的「指南」应该从第一条开始看，不是接着上次的滚动位置。
 * 3. **必须 `behavior: 'instant'`。** `index.css` 里有 `html { scroll-behavior: smooth }`，
 *    裸调 `scrollTo` 会被它拦成一段平滑滚动：实测采样 10 → 1243 → 1789 → 1800，
 *    用户看到的是「按完返回，页面自己往下滚」。
 * 4. **要等页面长够高，而且等多久都行（3 秒上限）。** 列表是异步拉的，返回瞬间
 *    DOM 只有骨架（页高 893、最多滚到 403），这时 `scrollTo(0, 1800)` 会被截断。
 *    早期版本用 rAF 轮询、90 帧上限，实测 1.5 秒就放弃，而数据要 1–2 秒才回来
 *    （采样卡在 403 不动）—— 所以改用 `ResizeObserver` 盯页高，高度一够立刻跳。
 * 5. **不能让浏览器自己也来恢复。** `history.scrollRestoration` 默认 `auto`，
 *    它会先按当前页高把位置顶到 403 这种「能到的最大处」，我们再跳 1800，
 *    观感是抖一下。所以改成 `manual`，全程由本组件决定落点。
 *
 * 和 `scrollMotion` 的配合：这个组件用 `useLayoutEffect`，在 reveal 的
 * `useEffect` 之前跑完，所以元素量 `getBoundingClientRect()` 时滚动位置已经正确，
 * `is-instant` 的判定不会把「其实在视口里」的条目错判成「在下面」。
 */
import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import { readGuideNav } from '../lib/guideNavMemory'

/** 等页高够的上限。超过就放弃（页面大概是加载失败了，别一直挂着眼）。 */
const MAX_WAIT_MS = 3000

export function ScrollRestoration() {
  const location = useLocation()
  const navigationType = useNavigationType()
  const positions = useRef(new Map<string, number>())

  // 关掉浏览器自己的恢复。开着的话它会跟我们抢：实测返回瞬间它先把我顶到
  // 246px（当前页高能到达的位置），我们随后再跳 1800，观感是「抖一下再跳」。
  // 交给 manual，全程由这里决定落点。
  useLayoutEffect(() => {
    const previous = history.scrollRestoration
    if (previous === 'auto') history.scrollRestoration = 'manual'
    return () => {
      history.scrollRestoration = previous
    }
  }, [])

  // 离开某个位置之前把它记下来。滚动事件是高频的，但这里只是写 Map，不做计算。
  //
  // 注意：这里**不能**在 effect 一开始就 `remember()` 一次。那会把「上一个页面的
  // scrollY」记到「新页面的 key」上 —— 实测就是这么坏的：列表滚到 1800 → 点进详情
  // （scrollY 归 0）→ 返回时读到的是 0，位置全丢。旧位置在滚动时就已经由 scroll
  // 事件记下了，卸载前再补一次即可。
  useLayoutEffect(() => {
    const remember = () => positions.current.set(location.key, window.scrollY)
    window.addEventListener('scroll', remember, { passive: true })
    return () => {
      window.removeEventListener('scroll', remember)
      // 卸载前再记一次：路由切换时 scroll 事件可能还没来得及触发。
      remember()
    }
  }, [location.key])

  useLayoutEffect(() => {
    if (navigationType !== 'POP') {
      // 从指南详情返回列表：列表页会等数据到齐后滚回「刚才点的那篇」（见 guideNavMemory），
      // 这里先别回顶 —— 否则会先闪到顶部、一秒后再跳下去。
      if (location.pathname === '/guides' && readGuideNav()?.guideId) return
      // `behavior: 'instant'` 不能省：index.css 里 `html { scroll-behavior: smooth }`，
      // 裸调 scrollTo(0,0) 会变成一段平滑滚动，进详情页时像在原地滑一下。
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
      return
    }
    const target = positions.current.get(location.key) ?? 0
    if (target <= 0) return

    let done = false
    let raf = 0
    let observer: ResizeObserver | null = null
    let timer = 0

    const cleanup = () => {
      done = true
      cancelAnimationFrame(raf)
      observer?.disconnect()
      observer = null
      clearTimeout(timer)
      window.removeEventListener('wheel', onUserInput)
      window.removeEventListener('touchstart', onUserInput)
      window.removeEventListener('keydown', onUserInput)
    }

    // 用户自己动手了就立刻让位 —— 别跟人抢滚动条。
    function onUserInput() {
      cleanup()
    }

    const jumpIfTallEnough = () => {
      if (done) return
      const reachable = document.documentElement.scrollHeight - window.innerHeight
      if (reachable < target) return
      window.scrollTo({ top: target, behavior: 'instant' as ScrollBehavior })
      cleanup()
    }

    raf = requestAnimationFrame(jumpIfTallEnough)
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(jumpIfTallEnough)
      observer.observe(document.body)
    }
    timer = window.setTimeout(cleanup, MAX_WAIT_MS)
    window.addEventListener('wheel', onUserInput, { passive: true })
    window.addEventListener('touchstart', onUserInput, { passive: true })
    window.addEventListener('keydown', onUserInput)

    return cleanup
  }, [location.key, navigationType])

  return null
}
