/**
 * 时不时从画面边缘跃出的一尾像素鲸（2026-12-09 花蝉）。
 *
 * 花的原话：「背景水印图案让它动起来，有不同的动画，并且时不时还有一个
 * 我们 logo 的像素大鲸鱼从各种角度以各种姿势随机游出来，那种跃出水面的感觉，
 * 可以从左右下三个方向跃出。」
 *
 * 几条约束（都是前面几轮踩过的）：
 * - **只能待在背景层。** 2026-12-04 那版「实心墨痕 + 波浪带」被否，不是因为他讨厌装饰，
 *   是那些东西横在「标题 → 正文」的必经之路上抢了视觉主导。这里整层 pointer-events:none、
 *   透明 0.1 上下，鲸鱼从文字底下穿过去，只在余光里动。
 * - **只动 transform / opacity。** 这层是 fixed 全屏，动 left/top 会每帧重排；
 *   transform 走合成层，代价小得多。
 * - **prefers-reduced-motion 一律不跃。** 不只是放慢——前庭敏感的人会难受，
 *   而且这条在验收时会被刻意打开来测。
 * - 一次只跃一头。同时两三头就变成屏保了。
 *
 * 姿势随机来自四个维度：方向（左/右/下）、倾角（±26°）、左右镜像、尺寸（110~210px）。
 * 持续时间 2.8~4.2s，间隔 18~44s —— 短于这个下限会烦人，长于上限就是「偶尔」。
 */

import { useEffect, useRef, useState } from 'react'

/**
 * 像素鲸：22×12，头朝右（含一格眼睛和一道水柱）、尾在左侧上下展开成叉形、
 * 腹部一个胸鳍。
 *
 * 这版是第五次改出来的（2026-12-09）。前面几版真机截图都给视觉模型判过：
 * - 第一版 23×11 细长实心块 → 「不像鲸鱼，像斜放的抽象色块，还缺尾巴」
 * - 第二版 → 「像长了四只脚 / 履带的长条鳄鱼」（腹部画了一排等距小方块）
 * - 第三版 → 「尾巴是一根细杆挑着个十字，像螺旋桨」
 * - 第四版 → 「能认出鲸鱼，但头尾靠一根牙签连着一具躯体」7/10
 * 教训：像素画里**比例比细节重要**。鲸的辨识度全靠「厚身子 + 叉尾 + 一格眼睛」，
 * 加脚、加长、加细都会立刻变成别的动物。
 */
const WHALE = [
  '......................................................##.',
  '.....................................................###.',
  '...................................................####..',
  '..................................................####...',
  '................................................######...',
  '...............................................######....',
  '.....................#############............#######....',
  '................#######################.....########.....',
  '........#####################.....#################......',
  '.################################################........',
  '##....##########################################.........',
  '##...############################################........',
  '###################################################......',
  '.#########################################..########.....',
  '...#..##############################..........#######....',
  '...#....############################...........#######...',
  '.........##########.............###.............########.',
  '........##############...............................####',
  '.........################................................',
  '..........#################..............................',
  '..............############...............................',
  '.................########................................',
]

function WhaleFigure({ flip }: { flip: boolean }) {
  const width = Math.max(...WHALE.map((row) => row.length))
  return (
    <svg
      viewBox={`0 0 ${width * 8} ${WHALE.length * 8}`}
      className="h-auto w-full"
      style={{ transform: flip ? 'scaleX(-1)' : undefined }}
      aria-hidden
    >
      <g fill="currentColor" shapeRendering="crispEdges">
        {WHALE.flatMap((row, r) =>
          [...row].map((ch, c) =>
            ch === '#' ? (
              <rect key={`${r}-${c}`} x={c * 8} y={r * 8} width={8} height={8} />
            ) : null,
          ),
        )}
      </g>
    </svg>
  )
}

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
    // 从下方跃出的那条要比横穿的更大些，才有「跃出水面」的分量
    // 57 格宽的真鲲鹏剪影：低于 170px 每格不到 3px，尾巴会糊成一根棍。
    size: from === 'bottom' ? 230 + Math.random() * 90 : 175 + Math.random() * 105,
    duration: 2800 + Math.random() * 1400,
    tilt: (Math.random() * 2 - 1) * 26,
    opacity: 0.18 + Math.random() * 0.08,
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
      <WhaleFigure flip={leap.flip} />
    </div>
  )
}
