/**
 * 分模块 / 分页面水印规格表（方案四，花蝉 2026-12-06 选定）。
 *
 * 两层区分，缺一层就退化成「全站一张脸」：
 * - **模块**决定色相 + 图案家族（public 赭石、status 玉、community 黛青、account 朱砂、admin/ops 墨灰）
 * - **页面**在家族里各取一个图案，并各自定角位、旋转、大小
 *
 * 为什么不给每个页面手写一条：全站 40+ 路由，手写会随页面数线性膨胀，
 * 而加页面的人多半想不起来回来补。所以「模块内有几条手工配置」+「其余按序号自动轮转」，
 * 新页面默认就有自己的脸，想特别调再补一条。
 *
 * 浓度：12-04 被否掉的装饰是 20%–36% 的**前景**墨痕；水印是背景层、压在内容之下，
 * 取 7%–9%。第一版按 4.5% 做，截图里几乎看不见（视觉复核判「等于没做」）。
 */

/** 像素图案：'#' 为实心，逐行写。宽度由最长行决定。 */
export const ART = {
  /** 鲲鹏：怒而飞，双翼若垂天之云 */
  PENG: [
    '#####........#####',
    '#...##......##...#',
    '.#...##....##...#.',
    '..#...##..##...#..',
    '...#...####...#...',
    '....##..##..##....',
    '.....######.#.....',
    '.......####.......',
    '........##........',
    '........##........',
  ],
  /**
   * 鲲：北冥之鱼。
   * 第一版是 16×7 的几乎实心块，放大到 168px 在纸面上就是一块灰白矩形
   * （2026-12-06 视觉复核判「突兀色块」）。改成左边收边的鱼身 + 中间断开 +
   * 右边上下两片尾鳍，轮廓才立得住。
   */
  KUN: [
    '.......#####..##',
    '.....##.....##.#',
    '...##.........##',
    '..##...........#',
    '.##............#',
    '..##...........#',
    '...##.........##',
    '.....##.....##.#',
    '.......#####..##',
  ],
  /** 红石粉：碎屑，只用在平铺层 */
  DUST: ['..#.....', '####....', '######..', '.#####..', '..####..', '...##...'],
  /** 红石火把 */
  TORCH: [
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
  ],
  /** 钻石镐 */
  PICK: [
    '.....##.##',
    '....#######',
    '...#######.',
    '..######...',
    '.######....',
    '.####......',
    '###........',
    '##.........',
  ],
  /**
   * 卷轴：公告 / 指南的「文书」意象。
   * 别画成同心回字 —— 那是「方块套方块」，看不出是卷轴（2026-12-06 视觉复核指出）。
   * 上下两根粗轴 + 中间两侧的纸卷边，这个轮廓才认得出。
   */
  SCROLL: [
    '.##########.',
    '#..........#',
    '############',
    '#..........#',
    '#..........#',
    '#..........#',
    '#..........#',
    '############',
    '#..........#',
    '.##########.',
  ],
  /** 印章：账号中心 */
  SEAL: [
    '##########',
    '#........#',
    '#.##..##.#',
    '#.##..##.#',
    '#........#',
    '#.##..##.#',
    '#.##..##.#',
    '#........#',
    '#........#',
    '##########',
  ],
  /** 信号塔：服务器状态 */
  SIGNAL: [
    '....##....',
    '...####...',
    '....##....',
    '....##....',
    '..######..',
    '....##....',
    '....##....',
    '..######..',
    '....##....',
    '.########.',
  ],
  /** 对话气泡：社区 */
  CHAT: [
    '.########.',
    '#........#',
    '#........#',
    '#........#',
    '#........#',
    '.########.',
    '..#.......',
    '.#........',
  ],
  /** 人形：成员名录 */
  MEMBER: [
    '...####...',
    '..#....#..',
    '..#....#..',
    '...####...',
    '..........',
    '.##....##.',
    '#........#',
    '#........#',
    '#........#',
  ],
  /** 日历：活动 / 日历 */
  CAL: ['##########', '#.#.#.#..#', '##########', '#.#.#.#..#', '##########'],
  /** 小旗：里程碑 / 更新日志 */
  FLAG: [
    '##########',
    '#........#',
    '#........#',
    '####......',
    '..#.......',
    '..#.......',
    '..#.......',
    '..#.......',
    '..#.......',
  ],
  /** 引号：社区帖子 */
  QUOTE: [
    '.########.',
    '##......##',
    '##......##',
    '.########.',
    '...##.....',
    '...##.....',
    '...##.....',
  ],
  /** 罗盘：后台 / 运维 */
  COMPASS: [
    '....##....',
    '...####...',
    '..#.##.#..',
    '.##.##.##.',
    '#...##...#',
    '#...##...#',
    '.##.##.##.',
    '..#.##.#..',
    '...####...',
    '....##....',
  ],
} as const

export type ArtKey = keyof typeof ART

export type WatermarkModule = 'public' | 'status' | 'community' | 'account' | 'admin' | 'ops'

interface Family {
  /** 该模块可用的图案，页面按序号在其中轮转 */
  arts: readonly ArtKey[]
}

const FAMILY: Record<WatermarkModule, Family> = {
  public: { arts: ['SCROLL', 'PICK', 'PENG', 'FLAG'] },
  status: { arts: ['SIGNAL', 'TORCH'] },
  // KUN 不放进任何背景家族：它是「时不时跃出边框」的专属彩蛋（2026-12-10 花蝉），
  // 背景主图再放同一头，一眼就看得出重了。
  community: { arts: ['CHAT', 'QUOTE', 'FLAG'] },
  account: { arts: ['SEAL', 'MEMBER', 'FLAG'] },
  admin: { arts: ['COMPASS', 'CAL', 'FLAG'] },
  ops: { arts: ['COMPASS', 'SIGNAL'] },
}

/** 角位池：都内缩 4%–9%，避免被视口边缘切成半个图案 */
const POSITIONS = [
  'right:5%;top:7%',
  'left:4%;bottom:8%',
  'right:6%;bottom:9%',
  'left:5%;top:8%',
] as const

const ROTATIONS = ['rotate(8deg)', 'rotate(-12deg)', 'rotate(4deg)', 'rotate(-6deg)'] as const

const SIZES = [132, 146, 156, 140] as const

/** 手工指定：常访问的页面给一个更贴切的位置，其余按序号轮转 */
const PINNED: Record<string, { art?: ArtKey; pos?: string; rot?: string; size?: number }> = {
  '/': { art: 'PENG', pos: 'right:4%;top:8%', rot: 'rotate(-6deg)', size: 150 },
  '/announcements': { art: 'SCROLL', pos: 'right:5%;top:7%', rot: 'rotate(8deg)', size: 138 },
  '/guides': { art: 'PICK', pos: 'left:4%;bottom:8%', rot: 'rotate(-14deg)', size: 142 },
  '/resources': { art: 'SCROLL', pos: 'right:6%;bottom:9%', rot: 'rotate(6deg)', size: 134 },
  '/members': { art: 'MEMBER', pos: 'left:5%;top:8%', rot: 'rotate(-4deg)', size: 146 },
  '/status': { art: 'SIGNAL', pos: 'right:6%;bottom:9%', rot: 'rotate(0deg)', size: 152 },
  '/community': { art: 'CHAT', pos: 'left:5%;bottom:9%', rot: 'rotate(-4deg)', size: 126 },
  '/exam': { art: 'SEAL', pos: 'right:6%;top:8%', rot: 'rotate(-10deg)', size: 148 },
  '/me/exams': { art: 'SEAL', pos: 'right:6%;top:8%', rot: 'rotate(-10deg)', size: 148 },
  '/admin': { art: 'COMPASS', pos: 'left:5%;bottom:7%', rot: 'rotate(12deg)', size: 148 },
  '/ops': { art: 'COMPASS', pos: 'right:5%;bottom:8%', rot: 'rotate(-8deg)', size: 144 },
}

/** 前缀 → 模块。顺序有意义：更长的前缀先匹配（/admin 与 /ops 都在最前，避免被 / 吃掉）。 */
const MODULE_PREFIXES: Array<[string, WatermarkModule]> = [
  ['/admin', 'admin'],
  ['/ops', 'ops'],
  ['/community', 'community'],
  ['/status', 'status'],
  ['/exam', 'account'],
  ['/me', 'account'],
  ['/login', 'account'],
  ['/register', 'account'],
]

/**
 * 路径 → 模块。公开内容（公告/指南/资源/成员/活动/日历/更新日志/搜索）都归 public。
 *
 * 注意：判断依据是**路径**而不是「已登录」，因为水印是视觉分区，不该随登录状态跳变
 * （`paper-light` 那套是主题，另有判据）。
 */
export function moduleOf(pathname: string): WatermarkModule {
  for (const [prefix, mod] of MODULE_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) return mod
  }
  return 'public'
}

export interface WatermarkSpec {
  module: WatermarkModule
  art: ArtKey
  pos: string
  rot: string
  size: number
}

/**
 * 路径 → 完整水印规格。
 *
 * 自动轮转的序号取**路径字符和**，不是「在本模块里的第几个」——
 * 后者需要一张全量路由表才知道顺序，加页面就得同步维护；用哈希则任何新路径
 * 都稳定地落到某一个图案上，同一页面刷新多少次都一样。
 */
export function watermarkOf(pathname: string): WatermarkSpec {
  const module = moduleOf(pathname)
  const arts = FAMILY[module].arts
  const pinned = PINNED[pathname]
  if (pinned) {
    const idx = pinned.art ? Math.max(0, arts.indexOf(pinned.art)) : 0
    return {
      module,
      art: pinned.art ?? arts[0],
      pos: pinned.pos ?? POSITIONS[idx % POSITIONS.length],
      rot: pinned.rot ?? ROTATIONS[idx % ROTATIONS.length],
      size: pinned.size ?? SIZES[idx % SIZES.length],
    }
  }
  let hash = 0
  for (let i = 0; i < pathname.length; i += 1) hash = (hash * 31 + pathname.charCodeAt(i)) >>> 0
  const idx = hash % arts.length
  return {
    module,
    art: arts[idx],
    pos: POSITIONS[hash % POSITIONS.length],
    rot: ROTATIONS[hash % ROTATIONS.length],
    size: SIZES[hash % SIZES.length],
  }
}
