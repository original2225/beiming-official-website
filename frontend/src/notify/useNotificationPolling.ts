/**
 * 未读通知轮询（2026-12-06）。
 *
 * 三个必须守的点：
 *  1. **首轮不弹历史**：第一次跑（本地没记过任何 id）只把现有未读写进「见过的」，
 *     一条都不弹。否则新登录的人会一次性被十几张卡片砸脸。
 *  2. **切回标签页补一次**：浏览器后台标签的 setInterval 会被节流，光靠 30 秒定时器
 *     回来时可能已经差好几条，所以可见性变回 visible 时立刻补一轮。
 *  3. **失败静默**：通知是副作用，接口抖一下不能影响页面本身，不弹错、不打断。
 */

import { useEffect } from 'react'
import { useAuthStore } from '../store/authStore'
import { getMyNotifications } from '../api/modules/account'
import { MAX_NOTICES, useNotifyStore } from './notifyStore'
import { mergeSeen, noticeFrom, pickNew, readSeen, writeSeen } from './notifDiff'

export const POLL_MS = 30_000

export function useNotificationPolling(): void {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated)

  useEffect(() => {
    if (!isAuthenticated) return

    let cancelled = false
    let timer: number | undefined
    let primed = false

    const tick = async () => {
      try {
        const page = await getMyNotifications({ page: 1, pageSize: 10, status: 'UNREAD' })
        if (cancelled) return

        // 未读列表的 total 就是未读条数，不用再单独打一次 unread-count
        useNotifyStore.getState().setUnread(page.total)

        const seen = readSeen()
        const fresh = pickNew(page.items, seen)
        writeSeen(mergeSeen(seen, page.items))

        // 首轮：只登记，不打扰
        if (!primed && seen.length === 0) {
          primed = true
          return
        }
        primed = true
        if (fresh.length === 0) return

        // 一次最多放三张，且按时间从旧到新推，这样最新的最终落在最上面
        const batch = fresh.slice(-MAX_NOTICES).reverse()
        for (const item of batch) {
          useNotifyStore.getState().notice(noticeFrom(item))
        }
      } catch {
        // 静默：拉不到就算了，下一轮还会再拉
      }
    }

    void tick()
    timer = window.setInterval(() => void tick(), POLL_MS)

    const onVisible = () => {
      if (document.visibilityState === 'visible') void tick()
    }
    document.addEventListener('visibilitychange', onVisible)

    return () => {
      cancelled = true
      if (timer !== undefined) window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [isAuthenticated])
}
