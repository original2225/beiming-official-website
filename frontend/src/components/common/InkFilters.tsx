/**
 * 墨边位移滤镜的全局定义。
 *
 * 2026-12-11：这三条 `feTurbulence + feDisplacementMap` 原来写在 AuthBook.tsx 的内联
 * `<svg>` 里 —— 只有登录/注册页活着的时候才存在。任何别处想复用 `.bm-ink-lobe`，
 * 引用 `url(#bm-ink-displace-a)` 都会指空，墨直接退化成「一个没有墨边的圆」
 * （圆还是圆的，只是没有絮状边）。所以把它提到 App 顶层，全站只定义一次。
 *
 * 三套 seed / 频率是给不同墨核轮换用的：共用一套噪声时，几个核的边缘会长得一模一样，
 * 叠起来又变回一个大圆（2026-12-10 花蝉：「墨能不能不规则，不要是纯圆的」）。
 *
 * filterUnits=userSpaceOnUse + 足够大的区域：滤镜默认按元素盒的 -10%~120% 裁，
 * 墨核放大后边缘会被切掉一截（2026-12-08 踩过）。
 */
const FILTERS = [
  { id: 'bm-ink-displace-a', seed: 11, freq: '0.009 0.014', scale: 96 },
  { id: 'bm-ink-displace-b', seed: 29, freq: '0.013 0.008', scale: 110 },
  { id: 'bm-ink-displace-c', seed: 47, freq: '0.006 0.011', scale: 84 },
] as const

export function InkFilters() {
  return (
    <svg width="0" height="0" aria-hidden="true" style={{ position: 'absolute' }}>
      {FILTERS.map((f) => (
        <filter key={f.id} id={f.id} filterUnits="userSpaceOnUse" x="-900" y="-900" width="2700" height="2700">
          <feTurbulence type="fractalNoise" baseFrequency={f.freq} numOctaves="4" seed={f.seed} result="bm-noise" />
          <feDisplacementMap in="SourceGraphic" in2="bm-noise" scale={f.scale} xChannelSelector="R" yChannelSelector="G" />
        </filter>
      ))}
    </svg>
  )
}
