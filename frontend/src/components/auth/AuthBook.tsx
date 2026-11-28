/**
 * 登录 / 注册卡 —— 浅色活页纸，两张独立的纸叠放（花蝉 2026-11-28 定稿 v9）
 *
 *   ╭ ○ ○ ○ ○ ○ ○ ╮   ← 纸自己的上沿打出正圆孔（纸上有开口，不是画在外面的环）
 *   │  登录页        │  ← 上面这张
 *   ╰───────────────╯
 *   ╭ ○ ○ ○ ○ ○ ○ ╮
 *   │  注册页        │  ← 下面这张（平时被上面那张盖住，看不到）
 *   ╰───────────────╯
 *
 * 翻页语义（花蝉 2026-11-28 纠正过的关键点）：
 *   · 是【两张纸】，不是一张纸正反翻。
 *   · 点「注册」：把【上面这张】（登录页）绕上边框翻走，翻到卡片外、落到背后，
 *     露出本来就压在下面的注册页。
 *   · 点「登录」：把那张纸翻回来，重新盖住注册页。
 *   · 所以永远只有「当前这一张」在动，另一张老老实实躺在原地等着露出来。
 *
 * 两种切换效果（花蝉 2026-11-28 定的）：
 *   variant='tear'  —— 撕纸：登录页从右下往左上被撕开，露出压在下面的注册页（默认）。
 *   variant='flip'  —— 翻页：登录页绕卡片中心翻走。
 * 撕纸更稳：纯 2D 裁切，不依赖 3D 变换和 perspective，卡片这个尺寸上不会显僵硬。
 *
 * 踩过的坑（别再改回去）：
 *   · 两页同时对转，转到 90° 时两页都不可见，会露出背景 → 只转要走的那一张。
 *   · 定位/尺寸写在基类；放进状态类会在切状态那一帧丢失，两页一起塌回文档流。
 *   · 容器不能 overflow:hidden，否则纸翻到一半就被裁掉。
 *   · 绕上边框转 180° 后纸会镜像到卡片上方，必须补 translateY(-100%) 且写在 rotate 之后。
 */

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LoginPageContent } from './LoginPageContent'
import { RegisterPageContent } from './RegisterPageContent'
import { CurlSheet } from './CurlSheet'
import { TearFx, useTearGeometry } from './TearSheet'

export type AuthPage = 'login' | 'register'

interface AuthBookProps {
  open: boolean
  page: AuthPage
  onClose: () => void
  onSwitchToPage: (page: AuthPage) => void
  /** 切换效果，默认 tear（撕纸） */
  variant?: SwitchVariant
}

/** 纸页翻动时长（ms），与 CSS 关键帧一致 */
const FLIP_MS = 700

/** 撕纸时长（ms） */
const TEAR_MS = 760

/** 切换效果。默认撕纸 */
export type SwitchVariant = 'tear' | 'flip'

/**
 * 正在翻的纸。
 *   away = 把当前这张翻走（点注册时：翻走登录页）
 *   back = 把翻走的那张翻回来（点登录时）
 */
type Flipping = { dir: 'away' | 'back'; mover: AuthPage; angle: number } | null

/** 每张纸的上沿打 6 个正圆孔 */
const HOLE_COUNT = 6

export function AuthBook({ open, page, onClose, onSwitchToPage, variant = 'tear' }: AuthBookProps) {
  const [flipping, setFlipping] = useState<Flipping>(null)
  /** 撕纸进度 0~1；正在撕的那张 = 撕之前还在上面的那张 */
  const [tear, setTear] = useState<{ progress: number; mover: AuthPage } | null>(null)
  const flipTimer = useRef<number | null>(null)
  const [scale, setScale] = useState(1)

  const clearFlipTimer = () => {
    if (flipTimer.current !== null) {
      window.clearTimeout(flipTimer.current)
      flipTimer.current = null
    }
  }
  useEffect(() => () => { clearFlipTimer() }, [])

  // 卡片比视口高时整体缩小，别把纸顶出屏幕
  useLayoutEffect(() => {
    if (!open) return
    const measure = () => {
      const el = document.querySelector<HTMLDivElement>('.bm-book')
      if (!el) return
      const need = el.offsetHeight / (scale || 1) + 40
      setScale(Math.max(0.72, Math.min(1, window.innerHeight / need)))
    }
    measure()
    const t = window.setTimeout(measure, 160)
    return () => window.clearTimeout(t)
  }, [open, page])

  useEffect(() => {
    if (!open) {
      clearFlipTimer()
      setFlipping(null)
      setTear(null)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [open])

  // 撕纸几何：卡片尺寸要实测，clip-path 直接加在 .bm-page 上。
  // 两页尺寸相同，所以只测一份；被撕的是哪张就把 ref 挂到哪张。
  const tearing = open && variant === 'tear' && !!tear
  const tearGeo = useTearGeometry(tear ? tear.progress : 0, tearing)
  /** 这张纸是不是正在被撕 */
  const isTearing = (leaf: AuthPage) => tearing && tear!.mover === leaf

  if (!open) return null

  /**
   * 翻页：用 rAF 连续推进「纸的弯曲角度」。
   * 不能用 CSS transition/keyframes —— 弯曲是多层叠出来的，只有外层角度在 0~-180 上连续变化，
   * 内层每层的 -bend 是固定值，叠起来才是弧面。角度必须由 JS 逐帧喂进去。
   *
   * 缓动：先快后慢（花蝉 2026-11-28）。用 1-(1-t)^3 的变体再压一下尾段，
   * 避免像 cubic-bezier 那样中段僵住。
   */
  const runFlip = (dir: 'away' | 'back') => {
    const mover: AuthPage = 'login'
    clearFlipTimer()
    const t0 = performance.now()
    const from = dir === 'away' ? 0 : -180
    const to = dir === 'away' ? -180 : 0

    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / FLIP_MS)
      // 先快后慢：前 35% 走掉约 60%
      const eased = t < 0.35
        ? (t / 0.35) * 0.6
        : 0.6 + ((t - 0.35) / 0.65) * 0.4
      // 尾段再收一下，避免"啪"地停住
      const soft = eased > 0.9 ? 0.9 + (eased - 0.9) * 0.6 : eased
      const angle = from + (to - from) * Math.min(1, soft)
      setFlipping({ dir, mover, angle })
      if (t < 1) {
        flipTimer.current = window.setTimeout(step, 16)
      } else {
        setFlipping(null)
      }
    }
    setFlipping({ dir, mover, angle: from })
    step()
  }

  /**
   * 撕纸：rAF 推进 progress 0→1。
   * 缓动用 easeIn：起手慢一点（纸要先吃上力），中段撕得快，末段收住 ——
   * 这是真撕纸的手感，和翻页的"先快后慢"正好相反。
   */
  const runTear = () => {
    clearFlipTimer()
    const mover: AuthPage = page
    const t0 = performance.now()
    const step = () => {
      const t = Math.min(1, (performance.now() - t0) / TEAR_MS)
      // 先快后慢：撕口一上来就该看见动静，后段收力（试过 t^1.7 起步，前 200ms 几乎不动）
      const eased = 1 - Math.pow(1 - t, 2.6)
      const progress = Math.min(1, eased)
      setTear({ progress, mover })
      if (t < 1) flipTimer.current = window.setTimeout(step, 16)
      else setTear(null)
    }
    setTear({ progress: 0, mover })
    step()
  }

  const switchTo = (next: AuthPage) => {
    if (next === page) return
    onSwitchToPage(next)
    if (variant === 'tear') runTear()
    else runFlip(next === 'register' ? 'away' : 'back')
  }

  /**
   * 每张纸的类名。
   *   静止时：当前页 is-top（在上面），另一页 is-under（压在下面看不见）。
   *   翻动时：只有 mover 那张拿翻动类，另一张保持 is-top / is-under 不动。
   */
  const pageClass = (leaf: AuthPage) => {
    // 撕纸：被撕的那张必须留在【最上层】（它才是要被撕开的那张），
    // 另一张老老实实 is-under。注意此时 page 已经切到目标页了，
    // 不能再按 page 判 is-top，否则目标页也变成 is-top 把被撕那张压住，
    // 结果撕裂口露出来的是目标页自己 —— 看着就"没动过"。
    if (tear) return tear.mover === leaf ? 'bm-page is-top' : 'bm-page is-under'
    if (flipping && flipping.mover === leaf) {
      return `bm-page ${flipping.dir === 'away' ? 'is-turning-away' : 'is-turning-back'}`
    }
    return page === leaf ? 'bm-page is-top' : 'bm-page is-under'
  }

  const renderHoles = () => (
    <div className="bm-holes" aria-hidden="true">
      {Array.from({ length: HOLE_COUNT }).map((_, i) => <span key={i} className="bm-hole" />)}
    </div>
  )

  return (
    <div className="fixed inset-0 z-50 flex overflow-y-auto py-6">
      <div className="auth-backdrop" onClick={onClose} />

      <div className="bm-book mx-auto my-auto" style={scale !== 1 ? { transform: `scale(${scale})` } : undefined}>
        <div className="bm-stack">
          {/* 下面那张：注册页。平时被上面那张完全盖住 */}
          <div
            ref={isTearing('register') ? tearGeo.ref : undefined}
            className={pageClass('register')}
            aria-hidden={page !== 'register'}
            style={isTearing('register') && tearGeo.geo ? { clipPath: tearGeo.geo.kept } : undefined}
            onAnimationEnd={(e) => { if (e.target === e.currentTarget) setFlipping(null) }}
          >
            {renderHoles()}
            <RegisterPageContent onClose={onClose} onSwitchToLogin={() => switchTo('login')} />
            {isTearing('register') && <TearFx geo={tearGeo.geo} size={tearGeo.size} />}
          </div>

          {/* 上面那张：登录页。翻走/翻回的都是它。
              翻动时把它换成「会弯的纸」——硬板绕轴转会变成一条线（看着像平移）。 */}
          <div
            ref={isTearing('login') ? tearGeo.ref : undefined}
            className={pageClass('login')}
            aria-hidden={page !== 'login'}
            style={isTearing('login') && tearGeo.geo ? { clipPath: tearGeo.geo.kept } : undefined}
            onAnimationEnd={(e) => { if (e.target === e.currentTarget) setFlipping(null) }}
          >
            {isTearing('login') ? (
              <>
                {renderHoles()}
                <LoginPageContent onClose={onClose} onSwitchToRegister={() => switchTo('register')} />
                {/* 纸背窄带/投影必须在这儿：在 .bm-page 外面，才不会被同一个 clip 裁掉 */}
                <TearFx geo={tearGeo.geo} size={tearGeo.size} />
              </>
            ) : variant === 'flip' && flipping && flipping.mover === 'login' ? (
              <CurlSheet angle={flipping.angle} bend={7}>
                {renderHoles()}
                <LoginPageContent onClose={onClose} onSwitchToRegister={() => switchTo('register')} />
              </CurlSheet>
            ) : (
              <>
                {renderHoles()}
                <LoginPageContent onClose={onClose} onSwitchToRegister={() => switchTo('register')} />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
