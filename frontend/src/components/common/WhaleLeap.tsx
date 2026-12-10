/**
 * 时不时从画面边缘跃出的一尾鲲鹏（2026-12-09 花蝉；2026-12-10 换成定稿素材）。
 *
 * 花的原话：「背景水印图案让它动起来，有不同的动画，并且时不时还有一个
 * 我们 logo 的像素大鲸鱼从各种角度以各种姿势随机游出来，那种跃出水面的感觉，
 * 可以从左右下三个方向跃出。」
 *
 * 几条约束（都是前面几轮踩过的）：
 * - **只能待在背景层。** 2026-12-04 那版「实心墨痕 + 波浪带」被否，不是因为他讨厌装饰，
 *   是那些东西横在「标题 → 正文」的必经之路上抢了视觉主导。这里整层 pointer-events:none、
 *   透明度 0.18~0.26，鲸鱼从文字底下穿过去，只在余光里动。
 * - **只动 transform / opacity。** 这层是 fixed 全屏，动 left/top 会每帧重排；
 *   transform 走合成层，代价小得多。
 * - **prefers-reduced-motion 一律不跃。** 不只是放慢——前庭敏感的人会难受，
 *   而且这条在验收时会被刻意打开来测。
 * - 一次只跃一头。同时两三头就变成屏保了。
 *
 * ── 2026-12-10：不再手画网格 ──
 * 前面几版手绘网格（22×12、57×22）都是凭手感画的，被否过四次。现在用他定稿的
 * `kunpeng-solid-240.png`（B 极简小翼版，240×91，单色 + alpha），
 * 通过 CSS mask 上色 —— 形状在 alpha 里，颜色由 `--whale-ink` 决定，
 * 换主题/模块不用重导图。
 *
 * 姿势随机来自四个维度：方向（左/右/下）、倾角（±26°）、左右镜像、尺寸。
 * 持续时间 2.8~4.2s，间隔 18~44s —— 短于这个下限会烦人，长于上限就是「偶尔」。
 */

import { useEffect, useRef, useState } from 'react'

type From = 'left' | 'right' | 'bottom'

interface Leap {
  id: number
  from: From
  size: number
  duration: number
  tilt: number
  opacity: number
  flip: boolean
}

const FROM_POOL: From[] = ['left', 'right', 'bottom', 'left', 'right', 'bottom', 'bottom']

function randomLeap(id: number): Leap {
  const from = FROM_POOL[Math.floor(Math.random() * FROM_POOL.length)]
  return {
    id,
    from,
    // 素材原生 240x91。从下方跃出的那条要比横穿的更大些，才有「跃出水面」的分量。
    size: from === 'bottom' ? 240 + Math.random() * 100 : 190 + Math.random() * 90,
    duration: 2800 + Math.random() * 1400,
    tilt: (Math.random() * 2 - 1) * 26,
    // 实心版在浅底上比轮廓版更「吃」背景：0.18 几乎看不见，0.28 也仍被视觉模型判「像脏斑」。
    // 视口比对下来 0.36~0.46 才是「一眼看得出是个跃出来的实影」而又不压正文的区间。
    opacity: 0.36 + Math.random() * 0.1,
    flip: Math.random() > 0.5,
  }
}

export function WhaleLeap() {
  const [leap, setLeap] = useState<Leap | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const seq = useRef(0)

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) return undefined

    // 首跳早一点（6~12s），让人知道这页会动；之后拉长到 18~44s 的「偶尔」。
    const schedule = (delay: number) => {
      timer.current = window.setTimeout(() => {
        seq.current += 1
        setLeap(randomLeap(seq.current))
        schedule(18000 + Math.random() * 26000)
      }, delay)
    }
    schedule(6000 + Math.random() * 6000)

    return () => window.clearTimeout(timer.current)
  }, [])

  if (!leap) return null

  return (
    <div
      key={leap.id}
      aria-hidden
      data-whale={leap.from}
      className={`bm-whale bm-whale--${leap.from}`}
      style={
        {
          '--whale-size': `${Math.round(leap.size)}px`,
          '--whale-dur': `${Math.round(leap.duration)}ms`,
          '--whale-tilt': `${leap.tilt.toFixed(1)}deg`,
          '--whale-op': leap.opacity.toFixed(3),
        } as React.CSSProperties
      }
      // 动画跑完就卸载，别在 DOM 里留一堆跑到终点的元素
      onAnimationEnd={() => setLeap(null)}
    >
      {/* 形状在 PNG 的 alpha 里，颜色由 CSS 的 --whale-ink 决定（mask 方案）。
          镜像写在里层，外层要留给 keyframes 的位移/倾斜，别打架。 */}
      <div
        className="bm-whale-art"
        style={{ transform: leap.flip ? 'scaleX(-1)' : undefined }}
      />
    </div>
  )
}
