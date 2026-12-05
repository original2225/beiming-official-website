/**
 * 站内通知提示中枢（2026-12-06）。
 *
 * 三条通道分清楚，别混：
 *   · notice —— 右上「信笺卡」：别人对我做了什么（考核出分、审核结果、活动提醒）。
 *   · toast  —— 右下三秒轻提示：我自己刚做了什么（保存成功、已复制、报名成功）。
 *   · 页内待办 —— 不归这里管：缺附件、驳回原因这类必须停在原地读完，浮窗一眨眼就错过。
 *
 * 为什么不把「通知」也做成 toast：通知要能回看、能点进去、能标已读，
 * 三秒就散的东西承载不了，所以它有自己的卡和队列。
 */

import { create } from 'zustand'

/** 右上最多同时叠三张，第四条起折成「更多在通知页」 */
export const MAX_NOTICES = 3

/** 信笺卡左侧竖线的三种颜色，对应三类事 */
export type NoticeKind = 'result' | 'todo' | 'remind'

export interface NotifyNotice {
  /** 幂等键：同一条通知重复推送只留一张 */
  key: string
  title: string
  body?: string
  kind: NoticeKind
  /** 点卡片去哪（站内路径）；没有就是纯展示 */
  to?: string
  /** 点了要不要顺手标已读 */
  notificationId?: string
}

export interface NotifyToast {
  key: string
  text: string
  /** 可选的撤销／重试，最多一个按钮 */
  actionLabel?: string
  onAction?: () => void
}

interface NotifyState {
  notices: NotifyNotice[]
  toasts: NotifyToast[]
  /**
   * 未读数：轮询拉到、页面读完都要往这里写，侧栏「通知」徽标读它。
   * 单独放一份是因为侧栏不在通知页的组件树里 —— 各算各的必然对不上。
   */
  unread: number
  setUnread: (count: number) => void
  /** 读完一条：减一（不低于 0），标已读失败时不该调用 */
  dropOneUnread: () => void
  notice: (input: NotifyNotice) => void
  dismissNotice: (key: string) => void
  /** 全部已读时把还挂着的卡一起收掉 —— 否则页面上刚清空、右上角还躺着三条 */
  clearNotices: () => void
  toast: (input: NotifyToast) => void
  dismissToast: (key: string) => void
  reset: () => void
}

let toastSeq = 0

export const useNotifyStore = create<NotifyState>((set) => ({
  notices: [],
  toasts: [],
  unread: 0,

  setUnread: (count) => set({ unread: Math.max(0, Math.trunc(count) || 0) }),
  dropOneUnread: () => set((state) => ({ unread: Math.max(0, state.unread - 1) })),

  // 新的在最上面；同 key 先剔掉旧的，避免同一条通知堆成两层
  notice: (input) =>
    set((state) => ({
      notices: [input, ...state.notices.filter((item) => item.key !== input.key)].slice(0, MAX_NOTICES),
    })),

  dismissNotice: (key) => set((state) => ({ notices: state.notices.filter((item) => item.key !== key) })),
  clearNotices: () => set({ notices: [] }),

  toast: (input) =>
    set((state) => ({
      toasts: [...state.toasts.filter((item) => item.key !== input.key), { ...input, key: input.key || `t${++toastSeq}` }].slice(-3),
    })),

  dismissToast: (key) => set((state) => ({ toasts: state.toasts.filter((item) => item.key !== key) })),

  reset: () => set({ notices: [], toasts: [] }),
}))

/**
 * 组件外调用入口（接口层、事件回调里用）。
 * 只在客户端运行，别在 SSR / 测试的模块顶层调用。
 */
export const notify = {
  notice: (input: Omit<NotifyNotice, 'key'> & { key?: string }) =>
    useNotifyStore.getState().notice({ ...input, key: input.key ?? `${input.notificationId ?? input.title}` }),
  toast: (text: string, options?: { actionLabel?: string; onAction?: () => void; key?: string }) =>
    useNotifyStore.getState().toast({
      text,
      key: options?.key ?? '',
      actionLabel: options?.actionLabel,
      onAction: options?.onAction,
    }),
  dismissNotice: (key: string) => useNotifyStore.getState().dismissNotice(key),
  dismissToast: (key: string) => useNotifyStore.getState().dismissToast(key),
}
