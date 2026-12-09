/**
 * 指南列表的目录记忆（2026-12-09 花蝉要求）。
 *
 * 场景：在 `/guides` 展开左栏、点进一篇，看完点「< 指南」回来。
 * 列表页是重新挂载的，组件内 state 留不住 —— 展开态会收回去、页面回到顶部。
 * 所以离开前把「哪些章/组是展开的、刚点的是哪篇」写进 sessionStorage：
 *   - 展开态原样恢复，左栏不收回；
 *   - 数据到齐后滚回那一篇。
 *
 * 放成独立模块是因为两处要用：GuideListPage 读写它，
 * ScrollRestoration 读它来决定「这次要不要先回顶」——
 * 不回顶的话页面停在原位等数据，只跳一次，不会先闪到顶部再滚下去。
 */
const KEY = 'beiming-guide-nav'

export type GuideNavMemory = { expanded: string[]; guideId?: string }

export function readGuideNav(): GuideNavMemory | null {
  try {
    const raw = window.sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as GuideNavMemory) : null
  } catch {
    return null
  }
}

export function saveGuideNav(memory: GuideNavMemory) {
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(memory))
  } catch {
    // 无痕模式写不进去就退化成默认状态，不影响阅读
  }
}

/**
 * 滚到位之后把「刚点的哪篇」清掉，免得下次主动点「指南」进列表又跳一次。
 * 展开态保留 —— 目录记住展开是正常预期，用户想收起可以自己点。
 */
export function clearGuideNavTarget() {
  const current = readGuideNav()
  if (!current?.guideId) return
  saveGuideNav({ expanded: current.expanded })
}
