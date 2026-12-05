/**
 * 通知提示层（2026-12-06）：右上信笺卡 + 右下轻提示。
 *
 * 挂在 AppShell 里、路由之外 —— 换页不该把已经弹出来的通知清掉。
 * 点击卡片：先跳转、顺手标已读；标已读失败不影响跳转（通知只是提醒，不是权限）。
 */

import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { markNotificationRead } from '../api/modules/account'
import { useNotifyStore, type NotifyNotice, type NotifyToast } from './notifyStore'
import { cn } from '../utils/cn'

/** 信笺卡停留时间；鼠标压上去就暂停，移开续走 */
export const NOTICE_MS = 6000
/** 右下回执三秒自散 */
export const TOAST_MS = 3000

function NoticeCard({ item }: { item: NotifyNotice }) {
  const dismiss = useNotifyStore((state) => state.dismissNotice)
  const navigate = useNavigate()
  const [paused, setPaused] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const rafRef = useRef<number | null>(null)
  const startedRef = useRef<number>(Date.now())

  useEffect(() => {
    startedRef.current = Date.now() - elapsed
    if (paused) return
    const step = () => {
      const spent = Date.now() - startedRef.current
      setElapsed(spent)
      if (spent >= NOTICE_MS) {
        dismiss(item.key)
        return
      }
      rafRef.current = window.requestAnimationFrame(step)
    }
    rafRef.current = window.requestAnimationFrame(step)
    return () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current)
    }
    // elapsed 只作为恢复起点读取，不进依赖，否则每帧重建
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused, item.key, dismiss])

  const open = () => {
    if (item.notificationId) {
      void markNotificationRead(item.notificationId)
        .then(() => useNotifyStore.getState().dropOneUnread())
        .catch(() => {
          // 标已读失败不拦跳转，也不动未读数（否则侧栏和真实状态对不上）
        })
    }
    dismiss(item.key)
    if (item.to) navigate(item.to)
  }

  return (
    <div
      className={cn('bm-notice', `bm-notice--${item.kind}`)}
      role="status"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <button className="bm-notice__close" aria-label="关闭这条提示" onClick={() => dismiss(item.key)}>
        ✕
      </button>
      <div className="bm-notice__meta">{item.kind === 'todo' ? '待办' : item.kind === 'remind' ? '提醒' : '结果'}</div>
      <button className="bm-notice__title" onClick={open} disabled={!item.to && !item.notificationId}>
        {item.title}
      </button>
      {item.body ? <p className="bm-notice__body">{item.body}</p> : null}
      <div className="bm-notice__bar" style={{ width: `${Math.min(100, (elapsed / NOTICE_MS) * 100)}%` }} />
    </div>
  )
}

function ToastRow({ item }: { item: NotifyToast }) {
  const dismiss = useNotifyStore((state) => state.dismissToast)

  useEffect(() => {
    const timer = window.setTimeout(() => dismiss(item.key), TOAST_MS)
    return () => window.clearTimeout(timer)
  }, [item.key, dismiss])

  return (
    <div className="bm-toast" role="status">
      <span className="bm-toast__dot" aria-hidden="true" />
      <span className="bm-toast__text">{item.text}</span>
      {item.actionLabel ? (
        <button
          className="bm-toast__action"
          onClick={() => {
            item.onAction?.()
            dismiss(item.key)
          }}
        >
          {item.actionLabel}
        </button>
      ) : null}
    </div>
  )
}

export function NotificationHub() {
  const notices = useNotifyStore((state) => state.notices)
  const toasts = useNotifyStore((state) => state.toasts)

  return (
    <>
      <div className="bm-notice-stack" aria-live="polite">
        {notices.map((item) => (
          <NoticeCard key={item.key} item={item} />
        ))}
      </div>
      <div className="bm-toast-stack" aria-live="polite">
        {toasts.map((item) => (
          <ToastRow key={item.key} item={item} />
        ))}
      </div>
    </>
  )
}
