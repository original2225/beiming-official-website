/**
 * 滚动编排 —— 只取四个：Parallax / RevealOnScroll / MaskReveal /（StickyHeader 的逻辑，见 PublicNav）。
 *
 * 抄自 beiming-ui `packages/core/src/components/ScrollMotion.tsx`（a41f7e9），
 * 官网 `package.json` 没有 `@beiming-ui/core`，两仓也没有 workspace 链接，
 * 所以是**抄规则而不是引依赖**：颜色只用官网已有的 `--color-*`，不新建第二套变量。
 *
 * 三条铁律（beiming-ui 真跑出来的，照做别问）：
 * 1. **被 clip-path 完全裁掉的元素不能自己观察自己**。Chrome 的 IntersectionObserver
 *    会把它算成 ratio 0，永远等不到「进视口」——死锁。观察没被裁的外层，裁剪只作用内层。
 * 2. **不要用 `animation-timeline: view()`**。本机 `@supports` 返回 true、`animation-range`
 *    也支持，但滚动前后 `transform` 恒为 0，动画根本没跑。视差一律 rAF + `translate3d`。
 * 3. 视差层只要永久带 transform 就建了包含块，里面的 `position: fixed` 会改成相对它定位 ——
 *    浮层不许放进视差层。
 */
import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, ElementType, ReactNode } from 'react'

/** 用户要求减少动效时，所有动效一律直达终态（元素照样出现，只是不补间）。 */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * 进入视口就置 true；`once=false` 时离开视口会复位。
 *
 * `instant` 表示「挂载那一刻就已经在视口里」——此时直接显示、不补间。
 * 这一条是为了让列表页也能安全挂 reveal：首页 Hero 不能挂 reveal 的原因
 * 正是「一进来就在视口，挂上会当场闪一下」，而这个标志把那个场景自动消掉。
 * 判据在 effect 里一次性量：元素上下边与视口的实际交集，不靠滚动位置猜。
 */
export function useInView<T extends HTMLElement>(once = true, rootMargin = '0px 0px -12% 0px') {
  const ref = useRef<T | null>(null)
  const [inView, setInView] = useState(false)
  const [instant, setInstant] = useState(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return
    }
    // 挂载即在视口内：直达终态，不做补间。一次性判定，之后交给 IO。
    const rect = el.getBoundingClientRect()
    const vh = window.innerHeight || 0
    if (vh > 0 && rect.top < vh && rect.bottom > 0) {
      setInstant(true)
      setInView(true)
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setInView(true)
            if (once) io.disconnect()
          } else if (!once) {
            setInView(false)
          }
        }
      },
      { rootMargin, threshold: 0.12 },
    )
    io.observe(el)
    return () => io.disconnect()
  }, [once, rootMargin])

  return { ref, inView, instant }
}

interface RevealProps {
  children: ReactNode
  /** 延迟 ms：同一排卡片按索引递增 80~100ms 就有瀑布感 */
  delay?: number
  /** 起始下移量 px。16 是有意的：弹簧曲线在 16px 上只过冲 1px，给 40px 就会晃。 */
  offset?: number
  once?: boolean
  as?: 'div' | 'section' | 'article' | 'li' | 'p'
  className?: string
}

/** 进视口淡入 + 上移到位。只挂首屏以下的区块 —— Hero 一进来就在视口里，挂上会当场闪一下。 */
export function RevealOnScroll({
  children,
  delay = 0,
  offset = 16,
  once = true,
  as = 'div',
  className = '',
}: RevealProps) {
  const { ref, inView, instant } = useInView<HTMLElement>(once)
  const Tag = as as ElementType

  return (
    <Tag
      ref={ref as never}
      className={['motion-reveal', inView ? 'is-in' : '', instant ? 'is-instant' : '', className]
        .filter(Boolean)
        .join(' ')}
      style={{ '--motion-delay': `${delay}ms`, '--motion-offset': `${offset}px` } as CSSProperties}
    >
      {children}
    </Tag>
  )
}

type MaskDirection = 'left' | 'right' | 'top' | 'bottom'

interface MaskProps {
  children: ReactNode
  from?: MaskDirection
  delay?: number
  className?: string
}

/**
 * 封面擦入。只给**有封面的图**用，不给整卡 —— 整卡从边缘擦进来会显得碎。
 * 外层不裁剪、负责被观察；内层负责 clip-path（见文件头铁律 1）。
 */
export function MaskReveal({ children, from = 'left', delay = 0, className = '' }: MaskProps) {
  const { ref, inView, instant } = useInView<HTMLDivElement>(true)

  return (
    <div ref={ref} className={['motion-mask-wrap', className].filter(Boolean).join(' ')}>
      <div
        data-from={from}
        className={['motion-mask', inView ? 'is-in' : '', instant ? 'is-instant' : ''].join(' ')}
        style={{ '--motion-delay': `${delay}ms` } as CSSProperties}
      >
        {children}
      </div>
    </div>
  )
}

/**
 * 阅读页「现在读到哪一节」。给左侧目录用：返回**最后一个已经滚过阈值**的锚点 id。
 *
 * 为什么不用 IntersectionObserver：这里的语义是「谁在视口顶部之上最近」，
 * 而不是「谁进来了」。用 IO 得同时跟踪进入和离开、还要处理一次滚过两节的情况，
 * 反而更绕。id 列表本身就是文档顺序，扫一遍取最后一个过了线的就够，一次 rAF 结束。
 *
 * `offset` 是判定线：顶栏粘住后占掉的高度，140px 大致是顶栏 + 一条呼吸。
 */
export function useActiveAnchor(ids: string[], offset = 140) {
  const [active, setActive] = useState('')
  const key = ids.join('\u0000')

  useEffect(() => {
    const list = key ? key.split('\u0000') : []
    if (!list.length) {
      setActive('')
      return
    }

    let ticking = false
    const apply = () => {
      ticking = false
      let current = ''
      for (const id of list) {
        const el = document.getElementById(id)
        if (!el) continue
        if (el.getBoundingClientRect().top > offset) break
        current = id
      }
      // 一章都没过线 = 还在标题/摘要那段，用户读的其实就是第一节，
      // 目录空着不亮反而像坏了。
      setActive(current || list[0])
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(apply)
    }

    apply()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', apply)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', apply)
    }
  }, [key, offset])

  return active
}

/**
 * 首页整屏视差背景。替代 `background-attachment: fixed`：
 * iOS Safari 完全无视那个属性、移动端等于没有视差，而且每帧都要重绘整屏大图。
 *
 * 背景层自身留了上下各 8% 的余量（`-inset-y-[8%]`），平移 ±6% 才不会露出边。
 * 返回值里的 `bgRef` 挂在背景层上，`wrapRef` 挂在 section 上（算进度用）。
 */
export function useParallaxBg(from = 6, to = -6) {
  const wrapRef = useRef<HTMLElement | null>(null)
  const bgRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const wrap = wrapRef.current
    const bg = bgRef.current
    if (!wrap || !bg) return
    if (prefersReducedMotion()) {
      bg.style.transform = ''
      return
    }

    let ticking = false
    const apply = () => {
      ticking = false
      const rect = wrap.getBoundingClientRect()
      const vh = window.innerHeight || 1
      // 0 = 刚从下沿进来，1 = 完全离开上沿
      const progress = Math.min(1, Math.max(0, (vh - rect.top) / (vh + rect.height || 1)))
      const offset = from + (to - from) * progress
      bg.style.transform = `translate3d(0, ${offset.toFixed(2)}%, 0)`
    }
    const onScroll = () => {
      if (ticking) return
      ticking = true
      requestAnimationFrame(apply)
    }

    apply()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', apply)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', apply)
      bg.style.transform = ''
    }
  }, [from, to])

  return { wrapRef, bgRef }
}
