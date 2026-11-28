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
}

/** progress: 0 = 完整，1 = 整张撕掉 */
export function geometry(progress: number, w: number, h: number, teeth: number, amp: number): Geom | null {
  if (progress <= 0.001) return null
  const c = 2 * (1 - progress) // u+v = c（归一化坐标）
  if (c <= 0.001) {
    return {
      kept: 'polygon(0px 0px,0px 0px,0px 0px)',
      rim: '', lip: '', shade: '', cast: '',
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
    const j = (prof[i] / 100) * amp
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

  return {
    kept: poly(keptPts),
    rim: path(line),
    lip: poly([...line, ...lipOuter.slice().reverse()]),
    shade: poly([...line, ...shadeOuter.slice().reverse()]),
    cast: poly([...lipOuter, ...castOuter.slice().reverse()]),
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
          <stop offset="0%" stopColor="#FFFDF4" />
          <stop offset="100%" stopColor="#E8E1CE" />
        </linearGradient>
        <filter id={`${uid}blur`} x="-40%" y="-40%" width="180%" height="180%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
      </defs>
      <polygon className="bm-tear-cast" points={toPoints(geo.cast)} filter={`url(#${uid}blur)`} />
      <polygon className="bm-tear-lip" points={toPoints(geo.lip)} fill={`url(#${uid}lip)`} />
      <polygon className="bm-tear-shade" points={toPoints(geo.shade)} />
      <path className="bm-tear-rim-dark" d={geo.rim} />
      <path className="bm-tear-rim-light" d={geo.rim} />
      <path className="bm-tear-rim-edge" d={geo.rim} />
    </svg>
  )
}
