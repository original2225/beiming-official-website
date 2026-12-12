/**
 * 页面级右键菜单：右键落在「空白处」（不在任何 `[data-ctx-item]` 上）时给一组动作。
 *
 * 为什么是「空白处」而不是整页接管：站内右键是分层的（后注册先问）。
 * 帖子卡片、成员卡片自己注册了元素级动作，页面级如果无条件接管，
 * 右键一条帖子就会冒出「新建文章」——位置全错。判 `closest('[data-ctx-item]')`
 * 就够处理这件事，列表项只要带上这个属性即可。
 *
 * items 为空时返回 null，让菜单继续往下掉（最后是浏览器原生菜单）。
 */
import { useEffect, useRef } from 'react'
import { useStationMenu, type MenuItem } from '../components/context-menu/StationMenu'

export function usePageMenu(items: MenuItem[]) {
  const { register } = useStationMenu()

  // resolver 只读 ref：菜单项数组每次渲染都是新引用，直接进依赖会反复重注册
  const itemsRef = useRef(items)
  itemsRef.current = items

  useEffect(() => {
    return register((event) => {
      const target = event.target as HTMLElement | null
      if (target?.closest('[data-ctx-item]')) return null
      const list = itemsRef.current
      return list.length > 0 ? list : null
    })
  }, [register])
}
