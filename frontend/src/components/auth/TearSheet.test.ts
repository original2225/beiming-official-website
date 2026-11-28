import { describe, it, expect } from 'vitest'
import { geometry } from './TearSheet'

/**
 * 只测纯几何函数（不渲染 DOM）。
 * 重点锁两件容易改坏的事：
 *   1. 撕掉的比例要对得上（别撕到一半跳变）
 *   2. 纸芯带的宽度必须随噪声起伏 —— 一旦退回等宽描边，"模切贴纸感"就回来了
 */

const W = 420
const H = 517

/** 从 polygon(...px ...px) 里取出坐标点 */
function ptsOf(polygon: string): [number, number][] {
  if (!polygon) return []
  return polygon
    .replace(/^polygon\(/, '')
    .replace(/\)$/, '')
    .split(',')
    .map((s) => {
      const [x, y] = s.trim().split(/\s+/)
      return [parseFloat(x), parseFloat(y)] as [number, number]
    })
}

/** 从 path 的 d 里取出坐标点 */
function pathPts(d: string): [number, number][] {
  if (!d) return []
  return [...d.matchAll(/[ML]\s*([-\d.]+)[ ,]+([-\d.]+)/g)].map((m) => [
    parseFloat(m[1]),
    parseFloat(m[2]),
  ])
}

/** 鞋带公式求多边形面积 */
function area(pts: [number, number][]) {
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length
    a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1]
  }
  return Math.abs(a / 2)
}

describe('TearSheet 撕纸几何', () => {
  it('progress=0 时不产生几何（保持整张纸不动）', () => {
    expect(geometry(0, W, H, 30, 5)).toBeNull()
  })

  it('撕得越多，保留面积单调变小', () => {
    const keeps: number[] = []
    for (const p of [0.1, 0.3, 0.5, 0.7, 0.9]) {
      const g = geometry(p, W, H, 30, 5)!
      keeps.push(area(ptsOf(g.kept)))
    }
    for (let i = 1; i < keeps.length; i++) {
      expect(keeps[i]).toBeLessThan(keeps[i - 1])
    }
    // 0.1 几乎整张在、0.9 几乎整张没了
    expect(keeps[0]).toBeGreaterThan(W * H * 0.85)
    expect(keeps[keeps.length - 1]).toBeLessThan(W * H * 0.1)
  })

  it('撕线两端落在卡片边界上（不会撕出画面外）', () => {
    for (const p of [0.15, 0.4, 0.6, 0.85]) {
      const g = geometry(p, W, H, 30, 5)!
      for (const [x, y] of pathPts(g.rim)) {
        // 允许 1px 误差（浮点 + 噪声扰动）
        expect(x).toBeGreaterThanOrEqual(-1)
        expect(x).toBeLessThanOrEqual(W + 1)
        expect(y).toBeGreaterThanOrEqual(-1)
        expect(y).toBeLessThanOrEqual(H + 1)
      }
    }
  })

  it('纸芯带宽度随噪声起伏，不是等宽（等宽=模切贴纸感）', () => {
    const g = geometry(0.5, W, H, 30, 5)!
    const line = pathPts(g.rim)
    const all = ptsOf(g.core)
    const inner = all.slice(line.length)
    expect(inner.length).toBeGreaterThan(10)

    // 每个内缘点到撕线的最近距离 = 该处纸芯带宽度
    const widths = inner
      .map((p) => Math.min(...line.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]))))
      .filter((w) => w < 40)

    const min = Math.min(...widths)
    const max = Math.max(...widths)
    // 最宽处至少是最窄处的 3 倍，否则就是等宽描边
    expect(max / Math.max(min, 0.01)).toBeGreaterThan(3)
    // 也不能无限宽（会盖住内容）
    expect(max).toBeLessThan(22)
  })

  it('带纤维和纸芯颗粒', () => {
    const g = geometry(0.45, W, H, 30, 5)!
    expect(g.fibers.split('M').length - 1).toBeGreaterThan(5)
    expect(g.grains.length).toBeGreaterThan(10)
    // 颗粒半径要小，别变成麻子
    for (const gr of g.grains) {
      expect(gr.r).toBeGreaterThan(0)
      expect(gr.r).toBeLessThan(2.5)
    }
  })

  it('同参数多次调用形状完全一致（噪声必须是固定种子）', () => {
    const a = geometry(0.5, W, H, 30, 5)!
    const b = geometry(0.5, W, H, 30, 5)!
    expect(a.kept).toBe(b.kept)
    expect(a.core).toBe(b.core)
    expect(a.fibers).toBe(b.fibers)
  })
})
