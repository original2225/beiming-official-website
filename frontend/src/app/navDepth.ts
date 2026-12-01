/**
 * 导航层级 —— 给「切页」定一个方向。
 *
 * 为什么需要它：全局统一的淡入只回答了「有没有过渡」，没回答「往哪个方向过渡」。
 * 列表 → 详情是「进入下一层」，详情 → 列表是「退回上一层」，两者视觉上应当相反；
 * 同级跳转（公告 ↔ 指南）则是平移，不该有任何纵深。
 *
 * 这是「转场方案」的最小可信实现：不引动画库、不改页面组件，只把路径折算成深度，
 * 由 AppShell 决定挂哪个方向的动画类。
 *
 * ── 为什么不用「斜杠段数」 ──
 * 段数是最省事的猜法，但在本项目的社区分区上直接错：
 *   /community/boards/:boardId   3 段  ← 某个板块的**帖子列表**
 *   /community/posts/:postId      3 段  ← 帖子**详情**
 * 段数相同，语义上一个浅一个深。段数判据会把「帖子列表 → 帖子详情」判成平移，
 * 丢掉的正是最需要方向感的那一跳。
 *
 * 所以改成**显式层级表**：模式越具体越优先，先匹配到的赢；都没命中才回退段数。
 * 加新模块时在这里补一行就行，判据是可读的、不是猜出来的。
 */

interface LevelRule {
  pattern: RegExp
  depth: number
}

/** 按「越具体越靠前」排。命中第一条即返回。 */
const LEVEL_RULES: LevelRule[] = [
  // 社区：帖子详情 > 帖子列表（板块内）> 板块列表
  { pattern: /^\/community\/posts\/[^/]+\/?$/, depth: 3 },
  { pattern: /^\/community\/boards\/[^/]+\/?$/, depth: 2 },
  { pattern: /^\/community\/new\/?$/, depth: 3 },
  { pattern: /^\/community\/?$/, depth: 1 },

  // 公开内容的「列表 → 详情」两段式
  { pattern: /^\/(announcements|guides|resources|activities)\/[^/]+\/?$/, depth: 2 },

  // 后台与运维：分区总览 1，具体管理页 2
  { pattern: /^\/admin\/?$/, depth: 1 },
  { pattern: /^\/admin\/[^/]+\/?$/, depth: 2 },
  { pattern: /^\/ops\/?$/, depth: 1 },
  { pattern: /^\/ops\/[^/]+\/?$/, depth: 2 },

  // 用户中心：所有页同层，不互相推挤
  { pattern: /^\/me\/[^/]+\/?$/, depth: 1 },
]

/** 路由路径 → 深度。命中层级表就用表里的值，否则回退斜杠段数。 */
export function navDepthOf(pathname: string): number {
  for (const rule of LEVEL_RULES) {
    if (rule.pattern.test(pathname)) return rule.depth
  }
  return pathname.split('/').filter(Boolean).length
}

/**
 * 两次路径之间的层次关系。
 *
 * - `deeper`：往下一层（列表 → 详情），新页面从右侧推入
 * - `shallower`：退回上一层（详情 → 列表），新页面从左侧退回
 * - `lateral`：同级或无关跳转，只做轻微淡入 + 上浮，不给纵深暗示
 *
 * 同深度但换了分区（公告 ↔ 指南）算 `lateral`：它们是并列关系，
 * 左右滑动会暗示「有前后顺序」，而实际上没有。
 */
export type NavDirection = 'deeper' | 'shallower' | 'lateral'

export function navDirectionOf(from: string, to: string): NavDirection {
  const fromDepth = navDepthOf(from)
  const toDepth = navDepthOf(to)
  if (toDepth > fromDepth) return 'deeper'
  if (toDepth < fromDepth) return 'shallower'
  return 'lateral'
}

/** 路径的第一段（首页 `/` 记作 `home`）。 */
function firstSegment(pathname: string): string {
  return pathname.split('/').filter(Boolean)[0] ?? 'home'
}

/**
 * 是否「换了一级分区」——只有这种跳转才播水墨擦过。
 *
 * 同一分区内部不播：列表 ↔ 详情由方向推入负责，再盖一层墨会把方向感冲掉；
 * `/me/profile` ↔ `/me/security` 更是同层平移，盖墨等于无端打扰。
 */
export function isMajorJump(from: string, to: string): boolean {
  if (from === to) return false
  if (navDepthOf(from) > 1 || navDepthOf(to) > 1) return false
  return firstSegment(from) !== firstSegment(to)
}
