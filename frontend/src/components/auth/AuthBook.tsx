/**
 * 登录 / 注册卡 —— 一张宣纸，墨迹渗开换页（花蝉 2026-12-08 推翻重做）
 *
 * 为什么推翻 v9「活页本 + 撕纸 + 上沿圆孔」：
 *   · 撕纸、圆孔、两张纸叠着翻 = 剪映模板 / PPT 的语言，做出来就是「加了特效」；
 *   · 全站是水墨 + 纸面，登录卡用文具语言，跟站点不在一个世界；
 *   · 墨渗不需要物理可信度：墨本来就不规则，2D 做得越不规则越像真；
 *     纸撕需要厚度和纤维，2D 越做越假。
 *
 * 现在：
 *   · 卡片是「一叠纸」：底下两张递暗的纸错位露边（不是两张完全重合）；
 *   · 登录↔注册用「一团墨从卡片上沿渗下来」盖住当前页，墨退时露出另一页；
 *   · 墨不是一块纯黑：浓墨核 + 淡墨晕 + 边缘积墨圈 + 飞白（见 index.css .bm-ink-blob）。
 *
 * 踩过的坑（别再改回去）：
 *   · 墨团本体必须是大圆（900px）再 scale，不能做成 1px 靠放大 ——
 *     SVG 滤镜区域按元素盒算，1px 的滤镜区只有 1.6px，墨边整片被裁掉。
 *   · 飞白遮罩不能用文档里的 <mask>（0×0 的 svg 里 mask 渲染尺寸为 0，等于没有），
 *     必须用自包含的 data URI。
 *   · 卡片必须 overflow:hidden，否则墨会渗出卡片外。
 *   · 表单字段、校验、提交、路由、接口一律没动。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LoginPageContent } from './LoginPageContent'
import { RegisterPageContent } from './RegisterPageContent'

export type AuthPage = 'login' | 'register'

interface AuthBookProps {
  open: boolean
  page: AuthPage
  onClose: () => void
  onSwitchToPage: (page: AuthPage) => void
}

/** 墨渗满整张卡的总窗口（ms）。2~3 团错峰起跑，晚的团也在这个窗口内铺完。 */
const INK_IN_MS = 560
/** 墨被纸吸走、露出另一页（ms） */
const INK_OUT_MS = 420
/** 着墨点数量：2~3 个（花蝉 2026-12-10：卡片内部随机多点着墨，不再固定从上沿渗） */
const INK_MIN_POINTS = 2
const INK_MAX_POINTS = 3

/**
 * 一团墨。
 *
 * 花蝉 2026-12-10 定：不固定从顶部开始，卡片内部随机 2~3 个着墨点；
 * 先慢后快（墨刚触纸只洇开一点点，后半程才铺满）；先重墨后轻墨（第一团最深、先落，
 * 后两团依次变淡、稍晚起跑）。
 */
interface InkPlume {
  /** 圆心在卡片内的相对位置（0~1） */
  x: number
  y: number
  /** 墨团本体直径（px）。与 index.css .bm-ink-blob 的 900 基准同量级 */
  size: number
  /** 起始浓度：1 / 0.82 / 0.64 —— 先重后轻 */
  weight: number
  /** 起跑延迟（ms）：0 / 90 / 180 —— 重墨先落 */
  delay: number
  /** 这团盖满整卡需要放到的 scale（由圆心到最远卡角算出） */
  cover: number
}

export function AuthBook({ open, page, onClose, onSwitchToPage }: AuthBookProps) {
  const [scale, setScale] = useState(1)
  const [plumes, setPlumes] = useState<InkPlume[]>([])
  const cardRef = useRef<HTMLDivElement>(null)
  const plumeEls = useRef<(HTMLDivElement | null)[]>([])
  const rafRef = useRef<number | null>(null)
  /** 墨盖满之后要换到的那一页 */
  const pendingRef = useRef<AuthPage | null>(null)
  /** 换页回调走 ref：它每次渲染都是新函数，进 effect 依赖会让动画重跑 */
  const switchPageRef = useRef(onSwitchToPage)
  switchPageRef.current = onSwitchToPage
  /** 墨渗进行中就别再响应点击（连点会把两段动画叠在一起） */
  const busyRef = useRef(false)

  const stopRaf = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current)
      rafRef.current = null
    }
  }

  useEffect(() => () => stopRaf(), [])

  // 卡片比视口高时整体缩小，别把纸顶出屏幕
  useLayoutEffect(() => {
    if (!open) return
    const measure = () => {
      const el = cardRef.current
      if (!el) return
      const need = el.offsetHeight / (scale || 1) + 72
      setScale(Math.max(0.72, Math.min(1, window.innerHeight / need)))
    }
    measure()
    const t = window.setTimeout(measure, 160)
    return () => window.clearTimeout(t)
  }, [open, page])

  useEffect(() => {
    if (!open) {
      stopRaf()
      busyRef.current = false
      pendingRef.current = null
      setPlumes([])
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  /** 一团墨要盖满整卡需要放到的 scale：圆心到最远卡角的距离 / 半径，留 10% 余量 */
  const coverScaleFor = (x: number, y: number, size: number, w: number, h: number) => {
    const dx = Math.max(x, 1 - x) * w
    const dy = Math.max(y, 1 - y) * h
    return (Math.sqrt(dx * dx + dy * dy) / (size / 2)) * 1.1
  }

  /** 随机 2~3 个着墨点：位置散在卡片内部，第一团最重、最先起跑 */
  const buildPlumes = (): InkPlume[] => {
    const card = cardRef.current
    const w = card?.clientWidth ?? 520
    const h = card?.clientHeight ?? 600
    const span = INK_MAX_POINTS - INK_MIN_POINTS + 1
    const count = INK_MIN_POINTS + Math.floor(Math.random() * span)
    const list: InkPlume[] = []
    for (let i = 0; i < count; i += 1) {
      // 落在卡内 24%~76%：贴着边会像「从边缝漏进来」，不像落墨
      const x = 0.24 + Math.random() * 0.52
      const y = 0.24 + Math.random() * 0.52
      const size = 900 - i * 110
      list.push({
        x,
        y,
        size,
        // 先重后轻：第一团满墨，后两团依次淡一档
        weight: 1 - i * 0.18,
        // 重墨先落，轻墨稍晚
        delay: i * 90,
        cover: coverScaleFor(x, y, size, w, h),
      })
    }
    return list
  }

  const switchTo = (next: AuthPage) => {
    if (next === page || busyRef.current) return

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) {
      onSwitchToPage(next)
      return
    }

    busyRef.current = true
    stopRaf()
    pendingRef.current = next
    setPlumes(buildPlumes())
  }

  /**
   * 墨团挂载后跑两段：
   *   ① 错峰铺开 —— 每团从自己的着墨点向外渗，先慢后快（t²）；
   *   ② 盖满换页 —— 墨把整张卡遮住的那一瞬换页，用户看不见；
   *      再被纸吸走：一边向外洇一边淡出。
   */
  useEffect(() => {
    if (plumes.length === 0) return
    const lastDelay = Math.max(...plumes.map((p) => p.delay))
    const span = Math.max(1, INK_IN_MS - lastDelay)
    const t0 = performance.now()

    const seep = () => {
      const now = performance.now() - t0
      let done = true
      plumes.forEach((p, i) => {
        const el = plumeEls.current[i]
        if (!el) return
        const t = Math.min(1, Math.max(0, (now - p.delay) / span))
        if (t < 1) done = false
        // 先慢后快：t² —— 墨刚触纸只洇开一小圈，后半程才铺满
        const eased = t * t
        el.style.transform = `scale(${(p.cover * eased).toFixed(4)})`
        // 重墨一上来就浓，轻墨随扩散渐显
        el.style.opacity = String(Math.min(1, p.weight * (0.45 + 0.55 * t)))
      })
      if (!done) {
        rafRef.current = requestAnimationFrame(seep)
        return
      }

      // 墨完全盖住才换页 —— 用户看不见这一下
      const target = pendingRef.current
      if (target) switchPageRef.current(target)

      // 第二段：墨被纸吸走，一边继续向外洇一边淡出
      const t1 = performance.now()
      const absorb = () => {
        const u = Math.min(1, (performance.now() - t1) / INK_OUT_MS)
        const eased = 1 - Math.pow(1 - u, 3)
        plumes.forEach((p, i) => {
          const el = plumeEls.current[i]
          if (!el) return
          el.style.transform = `scale(${(p.cover * (1 + 0.3 * eased)).toFixed(4)})`
          el.style.opacity = String(Math.max(0, p.weight * (1 - eased)))
        })
        if (u < 1) {
          rafRef.current = requestAnimationFrame(absorb)
          return
        }
        setPlumes([])
        pendingRef.current = null
        busyRef.current = false
      }
      rafRef.current = requestAnimationFrame(absorb)
    }
    rafRef.current = requestAnimationFrame(seep)
    // plumes 只在换页时整批替换，switchPageRef 指向最新回调，不需要别的依赖
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plumes])

  if (!open) return null

  const faceStyle = (active: boolean): React.CSSProperties =>
    active ? {} : { visibility: 'hidden', pointerEvents: 'none' }

  return (
    <div className="fixed inset-0 z-50 flex overflow-y-auto py-6">
      <div className="auth-backdrop" onClick={onClose} />

      {/* 墨边位移贴图：feTurbulence 生成噪声、feDisplacementMap 把圆边揉成墨边。
          filterUnits=userSpaceOnUse 给足范围，否则墨团边缘会被裁掉。 */}
      <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
        <filter id="bm-ink-displace" filterUnits="userSpaceOnUse" x="-700" y="-700" width="2300" height="2300">
          <feTurbulence type="fractalNoise" baseFrequency="0.009 0.014" numOctaves="4" seed="11" result="bm-noise" />
          <feDisplacementMap in="SourceGraphic" in2="bm-noise" scale="78" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>

      <div
        className="bm-book mx-auto my-auto"
        style={scale !== 1 ? { transform: `scale(${scale})` } : undefined}
      >
        {/* 一叠纸：底下两张递暗、错位露边 */}
        <div className="bm-sheet-under bm-sheet-under-1" aria-hidden="true" />
        <div className="bm-sheet-under bm-sheet-under-2" aria-hidden="true" />

        <div className="bm-card" ref={cardRef}>
          <div className="bm-face" style={faceStyle(page === 'login')} aria-hidden={page !== 'login'}>
            <LoginPageContent onClose={onClose} onSwitchToRegister={() => switchTo('register')} />
          </div>
          <div className="bm-face" style={faceStyle(page === 'register')} aria-hidden={page !== 'register'}>
            <RegisterPageContent onClose={onClose} onSwitchToLogin={() => switchTo('login')} />
          </div>

          {/* 墨层：盖在两面之上，只在换页那约 1 秒出现。每团墨自带随机圆心。 */}
          <div className="bm-ink" data-on={plumes.length > 0 ? 'true' : 'false'} aria-hidden="true">
            {plumes.map((p, i) => (
              <div
                key={i}
                ref={(el) => { plumeEls.current[i] = el }}
                className="bm-ink-blob"
                style={{
                  left: `${p.x * 100}%`,
                  top: `${p.y * 100}%`,
                  width: p.size,
                  height: p.size,
                  marginLeft: -p.size / 2,
                  marginTop: -p.size / 2,
                  opacity: 0,
                }}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}
