/**
 * 顶栏「考核」入口该不该出现（花蝉 2026-12-04 19:25）。
 *
 * 规则：
 * - 没通过考核的玩家 → 显示，位置在导航最后一项之后、搜索图标之前
 * - 通过之后 → 入口收起，改从个人中心「考核」看记录，也能在那儿申请重考
 * - 协助者及以上（HELPER / ADMIN / OWNER）→ 常驻，因为阅卷台也挂在这个页面上
 *
 * 判断只用现成接口，不新增端点：`GET /exams/me/sessions` 的第一页里
 * 只要有一条 `result === 'PASSED'`，就算这门考核已经过了。
 * 注意别拿 `status` 判断——补答中的试卷 status 仍是 IN_PROGRESS，
 * 但 result 已经是 PENDING，两者含义不同。
 */
import { useEffect, useState } from 'react'
import { getMyExamSessions } from '../api/modules/account'
import { useCurrentUser } from './useCurrentUser'

const REVIEWER_ROLES = new Set(['HELPER', 'ADMIN', 'OWNER'])

export interface ExamGate {
  /** 顶栏是否出现入口 */
  show: boolean
  /** 阅卷人：入口常驻，点进去能批卷 */
  reviewer: boolean
  /** 已经考过并通过 */
  passed: boolean
}

export function useExamGate(): ExamGate {
  const user = useCurrentUser()
  const reviewer = !!user && REVIEWER_ROLES.has(String(user.role))
  const [passed, setPassed] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!user) {
      setLoaded(true)
      return
    }
    let alive = true
    getMyExamSessions({ page: 1, pageSize: 5 })
      .then((page) => {
        if (!alive) return
        const items = (page as unknown as { items?: { result?: string }[] })?.items ?? []
        setPassed(items.some((item) => item?.result === 'PASSED'))
      })
      .catch(() => {
        // 接口挂了就不显示入口：宁可少一个按钮，也不要让人点进去看一屏错误
      })
      .finally(() => {
        if (alive) setLoaded(true)
      })
    return () => {
      alive = false
    }
  }, [user?.userId])

  if (!user) return { show: false, reviewer: false, passed: false }
  if (reviewer) return { show: true, reviewer: true, passed }
  // 第一次加载时先不显示，避免"闪一下又消失"
  if (!loaded) return { show: false, reviewer: false, passed: false }
  return { show: !passed, reviewer: false, passed }
}
