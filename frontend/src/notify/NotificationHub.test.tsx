/**
 * 通知提示层的交互（2026-12-06）：卡片能点、能关、关门不该顺手标已读。
 */

import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NotificationHub } from './NotificationHub'
import { useNotifyStore } from './notifyStore'

const markNotificationRead = vi.fn(async (_id: string) => ({}))
vi.mock('../api/modules/account', () => ({
  markNotificationRead: (id: string) => markNotificationRead(id),
}))

function setup() {
  return render(
    <MemoryRouter>
      <NotificationHub />
    </MemoryRouter>,
  )
}

describe('NotificationHub', () => {
  beforeEach(() => {
    useNotifyStore.getState().reset()
    markNotificationRead.mockClear()
    // jsdom 不一定有 rAF；这里给它一个不干活的桩，避免卡片进度条在测试里空转
    vi.stubGlobal('requestAnimationFrame', () => 0)
    vi.stubGlobal('cancelAnimationFrame', () => undefined)
  })

  it('有通知就渲染信笺卡，正文与分类都在', () => {
    useNotifyStore.getState().notice({
      key: 'n1',
      title: '入服考核已通过',
      body: '得分 86，可以继续走白名单流程。',
      kind: 'result',
    })
    setup()
    expect(screen.getByText('入服考核已通过')).toBeTruthy()
    expect(screen.getByText('结果')).toBeTruthy()
    expect(screen.getByText(/得分 86/)).toBeTruthy()
  })

  it('点 ✕ 只关卡片，不把通知标成已读', () => {
    useNotifyStore.getState().notice({ key: 'n2', title: '待审', kind: 'todo', notificationId: 'n2' })
    setup()
    fireEvent.click(screen.getByLabelText('关闭这条提示'))
    expect(useNotifyStore.getState().notices).toHaveLength(0)
    expect(markNotificationRead).not.toHaveBeenCalled()
  })

  it('点标题才标已读并关卡片（跳转交给路由）', () => {
    useNotifyStore.getState().notice({ key: 'n3', title: '可点进去', kind: 'result', notificationId: 'n3' })
    setup()
    fireEvent.click(screen.getByText('可点进去'))
    expect(markNotificationRead).toHaveBeenCalledWith('n3')
    expect(useNotifyStore.getState().notices).toHaveLength(0)
  })

  it('右下回执带撤销按钮时，点一下先执行回调再消失', () => {
    const onAction = vi.fn()
    useNotifyStore.getState().toast({ key: 't1', text: '报名成功', actionLabel: '撤销', onAction })
    setup()
    fireEvent.click(screen.getByText('撤销'))
    expect(onAction).toHaveBeenCalledTimes(1)
    expect(useNotifyStore.getState().toasts).toHaveLength(0)
  })
})
