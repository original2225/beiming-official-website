/**
 * 像素水印背景 — 分模块 / 分页面（方案四，花蝉 2026-12-06 选定）。
 *
 * 为什么是背景层而不是前景装饰：
 * 2026-12-04 那版「实心墨痕 + 波浪带 + 大日轮」被否，原话是「页面上方的波浪影响了视觉主导」。
 * 病根不在装饰本身，而在它们横在「标题 → 正文」这条必经之路上。
 * 水印的做法相反：fixed 铺满视口、压在内容之下（z-0，main 是 z-10）、
 * 全图 pointer-events:none —— 只在余光里给出质地，不参与阅读。
 *
 * ── 2026-12-06 改成分模块 / 分页面 ──
 * 之前全站只有一张脸：同一套图案、同一套四角排布，所以「每个页面背景都一样」。
 * 现在规格由 `watermarkSpec.ts` 按 pathname 算出：模块给色相与图案家族，
 * 页面在家族里取一个并定角位 / 旋转 / 大小。组件只负责「把 spec 画出来」，
 * 不判断自己在哪个页面 —— 判断集中在规格表一处，改起来不用满仓库找。
 *
 * 图案全部用手写像素网格（'#' 为实心），配 shape-rendering="crispEdges"，
 * 缩放时不会糊成照片，始终保持方块感。
 */

import { ART, watermarkOf, type ArtKey } from './watermarkSpec'
import { WhaleLeap } from './WhaleLeap'

interface GridProps {
  rows: readonly string[]
  size: number
  x?: number
  y?: number
  /** 镜像后画，用来让同一个图案在左右两侧不完全重复 */
  flip?: boolean
}

/** 把字符网格摊成一批 rect。宽高由最长的行决定，短行右侧留空。 */
function Grid({ rows, size, x = 0, y = 0, flip = false }: GridProps) {
  const width = Math.max(...rows.map((row) => row.length))
  const cells = []
  for (let r = 0; r < rows.length; r += 1) {
    const row = rows[r]
    for (let c = 0; c < row.length; c += 1) {
      if (row[c] !== '#') continue
      const col = flip ? width - 1 - c : c
      cells.push(
        <rect
          key={`${r}-${c}`}
          x={x + col * size}
          y={y + r * size}
          width={size}
          height={size}
        />,
      )
    }
  }
  return <>{cells}</>
}

/** 单个图案画成自适应宽度的 svg */
function Figure({ art, fill, flip }: { art: ArtKey; fill: string; flip?: boolean }) {
  const rows = ART[art]
  const width = Math.max(...rows.map((row) => row.length)) * 9 + 4
  const height = rows.length * 9 + 4
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" aria-hidden>
      <g fill={fill} shapeRendering="crispEdges">
        <Grid rows={rows} size={9} x={2} y={2} flip={flip} />
      </g>
    </svg>
  )
}

/**
 * 平铺层用的小碎屑。刻意只用 DUST 一种、只铺两点：
 * 大图案铺满整屏就从「纸里有纤维」变成「贴了张壁纸」，反而盖过角上那张主图。
 */
function ScatterLayer({ id, fill }: { id: string; fill: string }) {
  return (
    <svg className="h-full w-full" aria-hidden>
      <defs>
        <pattern id={id} width="300" height="300" patternUnits="userSpaceOnUse">
          {/* 这层 g 不能省：pattern 里的 rect 拿不到外部 color 继承，
              不写 fill 就回落到 SVG 默认的纯黑 —— 在宣纸上就是一片黑色乱码块。 */}
          <g fill={fill}>
            <Grid rows={ART.DUST} size={2.6} x={40} y={64} />
            <Grid rows={ART.DUST} size={2.2} x={196} y={200} />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  )
}

/** 'right:5%;top:7%' → { right: '5%', top: '7%' } */
function cssOf(pos: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const part of pos.split(';')) {
    const [k, v] = part.split(':')
    if (k && v) out[k.trim()] = v.trim()
  }
  return out
}

export function PixelWatermark({ pathname }: { pathname: string }) {
  const spec = watermarkOf(pathname)
  // 颜色由 CSS 变量按模块给（见 index.css 的 [data-wm-*] 段），组件不判深浅主题：
  // 墨底用淡纸白、宣纸用淡墨，同一个数字在亮底上明显更扎眼，必须各调各的。
  const fill = 'var(--watermark-ink)'
  // 每页给一套自己的慢节奏（2026-12-09 花蝉：水印要动起来、而且不同页面有不同动画）。
  // 全站同一个 duration 会变成「整页一起呼吸」，像屏幕坏了；按路径算个稳定的种子，
  // 同一页永远一致（刷新不跳节奏），不同页面之间错开 26s / 90s 的相位。
  const seed = [...pathname].reduce((n, ch) => n + ch.charCodeAt(0), 0)
  const floatDur = 38 + (seed % 27)
  const driftDur = 150 + (seed % 90)
  // pattern id 带路径，避免同一次渲染里两个水印抢同一个 defs
  const patternId = `bm-wm-${spec.module}-${pathname.replace(/[^a-zA-Z0-9]/g, '') || 'root'}`

  return (
    <div
      aria-hidden
      data-wm-module={spec.module}
      className="pointer-events-none fixed inset-0 z-0 select-none"
    >
      {/* 平铺层：极慢地斜向漂。这一层比视口四周各放大 320px，
          漂到 -300px 时四边仍然盖满，不会露出没铺到的空档。 */}
      <div
        className="bm-wm-drift absolute -inset-[320px]"
        style={{ animationDuration: `${driftDur}s` }}
      >
        <ScatterLayer id={patternId} fill={fill} />
      </div>

      {/* 主图：位置 / 旋转 / 大小全部来自规格表，都内缩过，不会被视口边缘切成半个。
          浮沉做在外层、静态旋转留在内层 —— 两个 transform 写在同一个元素上，
          keyframes 会整个覆盖 inline 的 rotate，图案会自己正过来一下。 */}
      <div
        className="bm-wm-float absolute"
        style={{
          ...cssOf(spec.pos),
          width: `clamp(${Math.round(spec.size * 0.62)}px, ${(spec.size / 12.8).toFixed(1)}vw, ${spec.size}px)`,
          animationDuration: `${floatDur}s`,
          animationDelay: `-${seed % 19}s`,
        }}
      >
        <div style={{ transform: spec.rot }}>
          <Figure art={spec.art} fill={fill} />
        </div>
      </div>

      {/* 偶尔从左边、右边或者底下跃出来的一尾鲸（2026-12-09）。 */}
      <WhaleLeap />
    </div>
  )
}

