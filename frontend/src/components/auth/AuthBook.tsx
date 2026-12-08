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

/** 墨从上沿渗满整张卡（ms） */
const INK_IN_MS = 428
/** 墨被纸吸走、露出另一页（ms） */
const INK_OUT_MS = 200

/** 墨团本体直径（px）。与 index.css .bm-ink-blob 的 width/height 保持一致。 */
const BLOB_SIZE = 900

export function AuthBook({ open, page, onClose, onSwitchToPage }: AuthBookProps) {
  const [scale, setScale] = useState(1)
  const [inkOn, setInkOn] = useState(false)
  const cardRef = useRef<HTMLDivElement>(null)
  const blobRef = useRef<HTMLDivElement>(null)
  const rafRef = useRef<number | null>(null)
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
      setInkOn(false)
      if (blobRef.current) blobRef.current.style.transform = 'scale(0)'
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  /**
   * 覆盖整张卡需要多大 scale。
   * 墨团圆心在卡片上沿中点，最远的卡角距离 = sqrt((w/2)^2 + h^2)，
   * 除以半径 450 再留 8% 余量。
   */
  const coverScale = () => {
    const card = cardRef.current
    if (!card) return 2
    const w = card.clientWidth
    const h = card.clientHeight
    const need = Math.sqrt((w / 2) * (w / 2) + h * h)
    return (need / (BLOB_SIZE / 2)) * 1.08
  }

  const setBlob = (s: number) => {
    if (blobRef.current) blobRef.current.style.transform = `scale(${s})`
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
    const full = coverScale()
    setInkOn(true)

    // 第一段：墨从卡片上沿渗下来，盖满整张卡。
    // 强 ease-out —— 墨一沾纸扩散最快，之后被纸纤维拖住。
    const t0 = performance.now()
    const seep = () => {
      const t = Math.min(1, (performance.now() - t0) / INK_IN_MS)
      const eased = 1 - Math.pow(1 - t, 3)
      setBlob(full * eased)
      if (t < 1) {
        rafRef.current = requestAnimationFrame(seep)
        return
      }
      // 墨完全盖住时才换页 —— 用户看不见这一下
      onSwitchToPage(next)

      // 第二段：墨被纸吸走。一边淡出一边继续向外洇，像墨在纸里散开。
      const t1 = performance.now()
      const absorb = () => {
        const u = Math.min(1, (performance.now() - t1) / INK_OUT_MS)
        const eased = 1 - Math.pow(1 - u, 2)
        setBlob(full * (1 + 0.35 * eased))
        if (blobRef.current) blobRef.current.style.opacity = String(1 - eased)
        if (u < 1) {
          rafRef.current = requestAnimationFrame(absorb)
          return
        }
        setInkOn(false)
        setBlob(0)
        if (blobRef.current) blobRef.current.style.opacity = ''
        busyRef.current = false
      }
      rafRef.current = requestAnimationFrame(absorb)
    }
    rafRef.current = requestAnimationFrame(seep)
  }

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

          {/* 墨层：盖在两面之上，只在换页那 628ms 出现 */}
          <div className="bm-ink" data-on={inkOn ? 'true' : 'false'} aria-hidden="true">
            <div className="bm-ink-blob" ref={blobRef} />
          </div>
        </div>
      </div>
    </div>
  )
}
