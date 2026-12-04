/**
 * 指南页的水面装饰：一枚低悬的日轮 + 一道缓缓推的墨浪。
 *
 * 为什么是这两个：北冥出自《逍遥游》的北海，意象是「深水」和「长夜里的天光」，
 * 不是常见的活泼海浪。所以日轮压得很低、几乎看不清轮廓，只在右上留一圈赭色余晖；
 * 墨浪走 34s / 52s，一正一反，慢到扫一眼察觉不到。
 *
 * 拆成两个组件而不是一个背景层，是因为第一版把波浪放在 360px 高的绝对定位层底部，
 * 结果实测落在文章列表中间（y≈416，第三条标题那一行），压着正文。
 * 现在：日轮还是绝对定位的背景（pointer-events:none，挡不住东西），
 * 波浪改成普通流的独立横带，夹在标题区与正文之间，永远不会和内容重叠。
 */

/** 日轮：只作背景，必须放在 `relative` 容器里。 */
export function GuideSun({ scale = 1, quiet = false }: { scale?: number; quiet?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className="guide-watermark pointer-events-none absolute inset-x-0 top-0 h-[300px] overflow-hidden"
    >
      <div
        className={`guide-sun${quiet ? ' guide-sun--quiet' : ''}`}
        style={{ width: 420 * scale, height: 420 * scale, top: -160 * scale, right: -110 * scale }}
      />
    </div>
  )
}

/**
 * 墨浪：一条独立的水面带，高度只有 46px。
 * 两条同路径、不同深浅、反向流动，才看不出是同一张图在平移。
 */
export function GuideTide({ className = '' }: { className?: string }) {
  return (
    <div aria-hidden="true" className={`guide-tide-band pointer-events-none relative ${className}`}>
      <svg className="guide-tide" viewBox="0 0 1200 40" preserveAspectRatio="none">
        <path
          d="M0,22 C120,14 220,30 360,20 C500,10 600,28 740,19 C880,10 1000,26 1200,18 L1200,40 L0,40 Z"
          fill="currentColor"
        />
      </svg>
      <svg className="guide-tide guide-tide-back" viewBox="0 0 1200 40" preserveAspectRatio="none">
        <path
          d="M0,22 C120,14 220,30 360,20 C500,10 600,28 740,19 C880,10 1000,26 1200,18 L1200,40 L0,40 Z"
          fill="currentColor"
        />
      </svg>
    </div>
  )
}
