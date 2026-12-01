import { createContext, useContext } from 'react'

/**
 * 本次换场是否「换了一级分区」——只有这种跳转才播水墨擦过。
 *
 * 放在独立文件里，不放 router.tsx：AppShell 也要用它，而 AppShell 被 router 引入，
 * 写在 router 里会形成 router → AppShell → router 的循环依赖，取值时容易拿到 undefined。
 */
export const NavMajorContext = createContext(false)

export function useNavMajor(): boolean {
  return useContext(NavMajorContext)
}
