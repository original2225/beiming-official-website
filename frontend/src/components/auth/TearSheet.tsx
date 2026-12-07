/**
 * TearSheet —— 撕纸切换（花蝉 2026-11-28 提的：从右下到左上的撕纸效果）
 *
 * 为什么用它：绕轴翻页在 420px 宽的卡片上始终有点"纸被折了一下"的僵硬感，
 * 撕纸是纯 2D 的裁切 + 一层纸背窄带 + 柔和投影，观感更实、也更稳。
 *
 * 原理（没有 3D，全是 2D）：
 *   1. clip-path 把这张纸裁掉一块 —— 撕线是 u+v=c 的对角线，叠加三层噪声当毛边。
 *      撕掉的是右下角，露出压在下面的那一页。
 *   2. 沿撕线往被撕掉那侧偏一条窄带，充作"翻卷起来的纸背面"，色比正面略暖略暗。
 *   3. 窄带外侧再偏一点画一条淡投影，影子落在露出的下层纸上 —— 这是厚度感的来源。
 *   4. 撕线本身压三根描边（暗/亮/极细），近似纸芯的断口。
 *
 * 踩过的坑（别再改回去）：
 *   · clip-path 必须加在【.bm-page 本身】上。纸色背景、横线、上沿圆孔全画在 .bm-page 上；
 *     只裁里面那层的话，整张不透明的纸照样盖住下一页，撕口下面看到的还是空白纸 ——
 *     表现为"撕了但什么都没露出来"（实测 elementsFromPoint 里 .bm-page bg=252,252,248 挡在中间）。
 *   · 纸背窄带 / 投影 / 断口描边要放在裁剪元素【外面】的兄弟 SVG 里，
 *     否则会被同一个 clip-path 一起裁掉。
 *   · 撕边的噪声必须是【固定种子】：每帧重新随机的话，撕口会疯狂抖动，像雪花屏。
 *   · 纸背窄带不能越过撕线太多 —— 早先试过把整个角折回来，会盖住下一页的内容。
 *   · 投影颜色要淡（.13 左右）且模糊大：纯黑硬影一眼假，像黑色夹层。
 *   · SVG 用实测的像素 viewBox，不要用 0 0 100 100 的百分比 —— 非等比拉伸会把描边压扁。
 */

import { useLayoutEffect, useMemo, useRef, useState } from 'react'

/** 撕线噪声：粗+中+细三层叠加，固定种子保证形状稳定 */
function makeProfile(n = 256) {
  let seed = 7
  const rnd = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    return seed / 0x7fffffff
  }
  const a: number[] = []
  const b: number[] = []
  const c: number[] = []
  for (let i = 0; i < n; i++) {
    a.push(rnd() * 2 - 1)
    b.push(rnd() * 2 - 1)
    c.push(rnd() * 2 - 1)
  }
  return a.map((_, i) => a[i] * 0.55 + b[i] * 0.30 + c[i] * 0.15)
}

const PROF = makeProfile()

/** 第二套固定种子随机：给纤维/颗粒用，与撕线独立但同样稳定 */
const RND2: number[] = (() => {
  let seed = 991
  const out: number[] = []
  for (let i = 0; i < 1024; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff
    out.push(seed / 0x7fffffff)
  }
  return out
})()
const r2 = (i: number) => RND2[((i % RND2.length) + RND2.length) % RND2.length]

function resample(n: number) {
  const out: number[] = []
  for (let i = 0; i <= n; i++) {
    const idx = (i / n) * (PROF.length - 1)
    const i0 = Math.floor(idx)
    const i1 = Math.min(PROF.length - 1, i0 + 1)
    const f = idx - i0
    out.push(PROF[i0] * (1 - f) + PROF[i1] * f)
  }
  return out
}

export interface Geom {
  kept: string
  rim: string
  lip: string
  shade: string
  cast: string
  /** 纸芯带：撕线往保留侧的一条【宽度随噪声起伏】的多边形（替代等宽描边） */
  core: string
  /** 纸纤维：从撕线往两侧伸出的细短丝 */
  fibers: string
  /** 纸芯颗粒：沿线撒的小碎点 */
  grains: { cx: number; cy: number; r: number; o: number }[]
}

/** progress: 0 = 完整，1 = 整张撕掉 */
export function geometry(progress: number, w: number, h: number, teeth: number, amp: number): Geom | null {
  if (progress <= 0.001) return null
  const c = 2 * (1 - progress) // u+v = c（归一化坐标）
  if (c <= 0.001) {
    return {
      kept: 'polygon(0px 0px,0px 0px,0px 0px)',
      rim: '',
      lip: '',
      shade: '',
      cast: '',
      core: '',
      fibers: '',
      grains: [],
    }
  }

  // 撕线与边框的两个交点
  let A: [number, number]
  let B: [number, number]
  if (c >= 1) {
    A = [1, c - 1]
    B = [c - 1, 1]
  } else {
    A = [c, 0]
    B = [0, c]
  }

  const dx = B[0] - A[0]
  const dy = B[1] - A[1]
  const len = Math.hypot(dx, dy) || 1
  const nx = dy / len
  const ny = -dx / len

  const prof = resample(teeth)
  const line: [number, number][] = []
  for (let i = 0; i <= teeth; i++) {
    const t = i / teeth
    const u = A[0] + dx * t
    const v = A[1] + dy * t
    // 两端（贴边框那两点）不扰动：一扰动就会把撕口推出卡片轮廓外，
    // 实测 -6.4px，视觉上是纸边外面的空气里冒出个小尖角。
    const edgeFade = Math.min(1, (i / teeth) * 6, ((teeth - i) / teeth) * 6)
    const j = (prof[i] / 100) * amp * edgeFade
    line.push([u + nx * j, v + ny * j])
  }

  const px = (p: [number, number]) => [p[0] * w, p[1] * h] as const
  const poly = (pts: [number, number][]) =>
    'polygon(' + pts.map((p) => {
      const q = px(p)
      return `${q[0].toFixed(1)}px ${q[1].toFixed(1)}px`
    }).join(',') + ')'
  const path = (pts: [number, number][]) =>
    pts.map((p, i) => {
      const q = px(p)
      return `${i ? 'L' : 'M'}${q[0].toFixed(1)} ${q[1].toFixed(1)}`
    }).join(' ')

  // 保留区（左上）
  const keptPts: [number, number][] = [[0, 0]]
  if (c >= 1) keptPts.push([1, 0], [1, c - 1])
  else keptPts.push([c, 0])
  keptPts.push(...line)
  if (c >= 1) keptPts.push([c - 1, 1], [0, 1])
  else keptPts.push([0, c])

  // 被撕掉那侧的法向：u+v 更大的一侧
  const mid: [number, number] = [(A[0] + B[0]) / 2 + nx * 0.02, (A[1] + B[1]) / 2 + ny * 0.02]
  const sgn = mid[0] + mid[1] > c ? 1 : -1

  const bandAt = (k: number): [number, number][] =>
    line.map((p, i) => {
      const wgt = 0.62 + 0.55 * Math.abs(prof[i] ?? 0)
      return [p[0] + nx * sgn * 0.050 * k * wgt, p[1] + ny * sgn * 0.050 * k * wgt]
    })

  const lipOuter = bandAt(1)
  const shadeOuter = bandAt(0.45)
  const castOuter = bandAt(2.5)

  /**
   * 纸芯带：宽度随噪声起伏，替代原来那三根等宽描边。
   * 位置在【保留侧】（真纸撕开时露出的纸芯在内侧，不是外侧）。
   * 0.006 + |噪声|*0.022 归一化 ≈ 2.5~12px，所以有的地方几乎没有白边、有的地方一大块。
   */
  const coreIn = line.map((p, i) => {
    const jt = Math.abs(prof[i] ?? 0)
    const wgt = 0.006 + jt * 0.022 * (0.7 + 0.6 * r2(i * 3))
    return [p[0] - nx * sgn * wgt, p[1] - ny * sgn * wgt] as [number, number]
  })
  const core = poly([...line, ...coreIn.slice().reverse()])

  /**
   * 纤维：沿线每隔一两个点，从撕线往两侧挑一根细丝。
   * 长度 2~11px，方向偏法向 ±30° 抖动（真纸纤维不会都严格垂直断口）。
   */
  const fiberSegs: string[] = []
  for (let i = 0; i < line.length; i++) {
    const r = r2(i * 7 + 13)
    if (r > 0.62) continue // 只挑一部分位置长纤维，太密会像刷子
    const p0 = px(line[i])
    const side = r2(i * 11 + 5) > 0.5 ? 1 : -1 // 两侧都可能有
    const lenPx = 2 + r2(i * 17 + 3) * 9
    const skew = (r2(i * 23 + 9) - 0.5) * 1.05 // ±0.52rad ≈ ±30°
    const ang = Math.atan2(ny * side, nx * side) + skew
    const p1: [number, number] = [p0[0] + Math.cos(ang) * lenPx, p0[1] + Math.sin(ang) * lenPx]
    const bow = (r2(i * 29 + 1) - 0.5) * lenPx * 0.55 // 弧度，别画成直线
    const mx = (p0[0] + p1[0]) / 2 - Math.sin(ang) * bow
    const my = (p0[1] + p1[1]) / 2 + Math.cos(ang) * bow
    fiberSegs.push(
      `M${p0[0].toFixed(1)} ${p0[1].toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${p1[0].toFixed(1)} ${p1[1].toFixed(1)}`
    )
  }

  /** 纸芯颗粒：贴着撕线撒小碎点，模拟断裂处的纸浆碎屑 */
  const grains: Geom['grains'] = []
  for (let i = 0; i < line.length; i++) {
    const n = Math.floor(r2(i * 31 + 7) * 3) // 每点 0~2 颗
    for (let k = 0; k < n; k++) {
      const t = r2(i * 37 + k * 13 + 2) - 0.5
      const p = px(line[i])
      const off = (r2(i * 41 + k * 7 + 5) - 0.5) * 0.03
      grains.push({
        cx: p[0] + nx * off * w,
        cy: p[1] + ny * off * h,
        r: 0.5 + r2(i * 43 + k * 11) * 1.3,
        o: 0.18 + r2(i * 47 + k * 3) * 0.34,
      })
      void t
    }
  }

  return {
    kept: poly(keptPts),
    rim: path(line),
    lip: poly([...line, ...lipOuter.slice().reverse()]),
    shade: poly([...line, ...shadeOuter.slice().reverse()]),
    cast: poly([...lipOuter, ...castOuter.slice().reverse()]),
    core,
    fibers: fiberSegs.join(' '),
    grains,
  }
}

/**
 * 量卡片实际尺寸，把归一化几何换成像素。
 * 返回的 ref 要挂在【被裁的那个元素】上（.bm-page）。
 */
export function useTearGeometry(progress: number, active: boolean) {
  const ref = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 420, h: 517 })

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const r = el.getBoundingClientRect()
      if (r.width > 1) setSize({ w: r.width, h: r.height })
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [active])

  const geo = useMemo(
    () => (active ? geometry(progress, size.w, size.h, 30, 5) : null),
    [progress, size.w, size.h, active]
  )

  return { ref, geo, size }
}

/** 撕口的纸背窄带 + 投影 + 断口描边。必须渲染在被裁元素的【外面】 */
export function TearFx({ geo, size }: { geo: Geom | null; size: { w: number; h: number } }) {
  const uid = useRef(`t${Math.random().toString(36).slice(2, 8)}`).current

  const toPoints = (polygon: string) =>
    polygon
      .replace(/^polygon\(/, '')
      .replace(/\)$/, '')
      .split(',')
      .map((s) => s.trim().replace(/px/g, '').replace(/\s+/g, ','))
      .join(' ')

  if (!geo) return null

  return (
    <svg
      className="bm-tear-fx"
      viewBox={`0 0 ${size.w} ${size.h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}lip`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--color-tear-top)" />
          <stop offset="100%" stopColor="var(--color-tear-bottom)" />
        </linearGradient>
        <filter id={`${uid}blur`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      {/* 投影 → 纸背窄带 → 暗部 */}
      <polygon className="bm-tear-cast" points={toPoints(geo.cast)} filter={`url(#${uid}blur)`} />
      <polygon className="bm-tear-lip" points={toPoints(geo.lip)} fill={`url(#${uid}lip)`} />
      <polygon className="bm-tear-shade" points={toPoints(geo.shade)} />

      {/* 纸芯带：宽度随噪声起伏，替代原来三根等宽描边（等宽=模切贴纸感） */}
      <polygon className="bm-tear-core" points={toPoints(geo.core)} />
      {/* 撕线本身压一道极细暗线，给纸芯带收边 */}
      <path className="bm-tear-rim-edge" d={geo.rim} />

      {/* 纸纤维：从断口伸出的细丝，两侧都有 */}
      <path className="bm-tear-fiber" d={geo.fibers} />

      {/* 纸芯颗粒：贴着撕线撒的碎屑 */}
      {geo.grains.map((g, i) => (
        <circle
          key={i}
          className="bm-tear-grain"
          cx={g.cx}
          cy={g.cy}
          r={g.r}
          opacity={g.o}
        />
      ))}
    </svg>
  )
}
