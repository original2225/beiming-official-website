/**
 * 像素水印背景 — 北冥主题（鲲鹏 / 红石 / 钻石镐 / 鲲鱼）。
 *
 * 为什么是背景层而不是前景装饰：
 * 2026-12-04 那版「实心墨痕 + 波浪带 + 大日轮」被否，原话是「页面上方的波浪影响了视觉主导」。
 * 病根不在装饰本身，而在它们横在「标题 → 正文」这条必经之路上。
 * 水印的做法相反：fixed 铺满视口、压在内容之下（z-0，main 是 z-10）、
 * 全图 pointer-events:none、浓度压到 5% 上下 —— 只在余光里给出质地，不参与阅读。
 *
 * 图案全部用手写像素网格（'#' 为实心），配 shape-rendering="crispEdges"，
 * 缩放时不会糊成照片，始终保持方块感。颜色走 currentColor，
 * 深浅两套皮由 --watermark-ink 决定（见 index.css），组件本身不判主题。
 */

import type { ReactElement } from 'react'

/** 鲲鹏：怒而飞，双翼若垂天之云。俯冲姿态，两侧对称。 */
const PENG = [
  '######......######',
  '.#####......#####.',
  '..####......####..',
  '...###......###...',
  '....##......##....',
  '......######......',
  '.....########.....',
  '......######......',
  '.......####.......',
  '........##........',
]

/** 鲲：北冥之鱼，压在下半页边缘，和鹏一上一下呼应。 */
const KUN = [
  '...########.....',
  '.##############.',
  '################',
  '################',
  '.##############.',
  '...###...###....',
  '....#.....#.....',
]

/** 红石粉：矿里挖出来的那点碎屑，散在角落当点缀。 */
const DUST = [
  '..#.....',
  '####....',
  '######..',
  '.#####..',
  '..####..',
  '...##...',
  '........',
]

/** 红石火把：竖杆 + 顶端发光块 + 底座。 */
const TORCH = [
  '..##..',
  '..##..',
  '.####.',
  '..##..',
  '..##..',
  '..##..',
  '..##..',
  '..##..',
  '..##..',
  '.##...',
  '##....',
]

/** 钻石镐：斜柄 + 分叉的镐头，MC 工具里最好认的轮廓。 */
const PICKAXE = [
  '.....##.##',
  '....#######',
  '...#######.',
  '..######...',
  '.######....',
  '.####......',
  '###........',
  '##.........',
]

interface GridProps {
  rows: string[]
  size: number
  x?: number
  y?: number
  /** 镜像后画，用来让同一个图案在左右两侧不完全重复 */
  flip?: boolean
}

/** 把字符网格摊成一批 rect。宽高由最长的行决定，短行右侧留空。 */
function Grid({ rows, size, x = 0, y = 0, flip = false }: GridProps) {
  const width = Math.max(...rows.map((row) => row.length))
  const cells: ReactElement[] = []
  rows.forEach((row, r) => {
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
  })
  return <>{cells}</>
}

export function PixelWatermark() {
  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 z-0 select-none text-[color:var(--watermark-ink)]"
    >
      {/* 平铺层：小图案稀疏撒满整屏，给的是「纸里有纤维」的质地，
          间距留得很开，避免变成一张壁纸。 */}
      <svg className="h-full w-full" aria-hidden>
        <defs>
          <pattern id="bm-pixel-scatter" width="260" height="260" patternUnits="userSpaceOnUse">
            {/* 这层 g 不能省：pattern 里的 rect 拿不到外部 color 继承，
                不写 fill 就回落到 SVG 默认的纯黑 —— 在宣纸上就是一片黑色乱码块。 */}
            <g fill="var(--watermark-ink)">
              <Grid rows={DUST} size={3} x={18} y={30} />
              <Grid rows={DUST} size={2} x={168} y={196} />
              <Grid rows={TORCH} size={3} x={214} y={44} />
              <Grid rows={PICKAXE} size={2.5} x={96} y={150} />
            </g>
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#bm-pixel-scatter)" />
      </svg>

      {/* 四个角的大图。用百分比定位而不是固定 px，
          窄屏时跟着收，不会挤到中间的文字栏里。 */}
      <div className="absolute -left-6 top-[8%] w-[clamp(120px,17vw,240px)]">
        <Peng />
      </div>
      <div className="absolute -right-8 top-[38%] w-[clamp(96px,13vw,180px)] -scale-x-100">
        <Pickaxe />
      </div>
      <div className="absolute -left-10 bottom-[12%] w-[clamp(110px,15vw,200px)]">
        <KunFigure />
      </div>
      <div className="absolute -right-4 bottom-[6%] w-[clamp(90px,12vw,160px)] rotate-6">
        <TorchFigure />
      </div>
    </div>
  )
}

function Peng() {
  return (
    <svg viewBox="0 0 160 100" className="h-auto w-full" aria-hidden>
      <g fill="var(--watermark-ink)" shapeRendering="crispEdges">
        <Grid rows={PENG} size={9} x={2} y={2} />
      </g>
    </svg>
  )
}

function KunFigure() {
  return (
    <svg viewBox="0 0 160 90" className="h-auto w-full" aria-hidden>
      <g fill="var(--watermark-ink)" shapeRendering="crispEdges">
        <Grid rows={KUN} size={10} x={2} y={8} />
      </g>
    </svg>
  )
}

function Pickaxe() {
  return (
    <svg viewBox="0 0 110 90" className="h-auto w-full" aria-hidden>
      <g fill="var(--watermark-ink)" shapeRendering="crispEdges">
        <Grid rows={PICKAXE} size={9} x={6} y={2} />
      </g>
    </svg>
  )
}

function TorchFigure() {
  return (
    <svg viewBox="0 0 80 110" className="h-auto w-full" aria-hidden>
      <g fill="var(--watermark-ink)" shapeRendering="crispEdges">
        <Grid rows={TORCH} size={9} x={4} y={4} />
      </g>
    </svg>
  )
}
