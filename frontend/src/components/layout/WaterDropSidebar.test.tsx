/**
 * 右缘热区（2026-12-06 花蝉：「将鼠标挪到靠近右边线的时候就弹出来，不再是只在正中心，
 * 交互范围稍微大一点」）。
 *
 * 判据：悬停 `.bm-drop-edge` 必须直接进 peek；离开后 HIDE_DELAY(3000) 到点必须回 hidden。
 * 第二条尤其重要 —— 如果 leave 没被我们的处理器接住，DWELL_DELAY 同样是 3000，
 * 面板会在同一时刻变成 open，看上去像「离开后自己弹开了」。所以断言的是「既不是 peek
 * 也不是 open」，而不是只断言「不是 peek」。
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, fireEvent, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { WaterDropSidebar } from './WaterDropSidebar'
import { useAuthStore } from '../../store/authStore'
import { useNotifyStore } from '../../notify/notifyStore'

const testUser = {
  userId: 'usr_edge_test',
  username: 'edge',
  displayName: 'edge',
  role: 'USER',
  publicId: '丙午-0000',
} as never

function panelClass(container: HTMLElement): string {
  return container.querySelector('.bm-drop')?.className ?? ''
}

describe('WaterDropSidebar 右缘热区', () => {
  beforeEach(() => {
    useAuthStore.setState({ token: 'test-token', user: testUser, isAuthenticated: true })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('悬停右缘热区就弹 peek，离开 3 秒回 hidden', () => {
    vi.useFakeTimers()
    const { container } = render(
      <MemoryRouter>
        <WaterDropSidebar />
      </MemoryRouter>,
    )

    const edge = container.querySelector('.bm-drop-edge') as HTMLElement | null
    expect(edge).toBeTruthy()

    act(() => {
      fireEvent.mouseEnter(edge as HTMLElement)
    })
    expect(panelClass(container)).toContain('is-peek')

    act(() => {
      fireEvent.mouseLeave(edge as HTMLElement)
    })
    act(() => {
      vi.advanceTimersByTime(3100)
    })

    const after = panelClass(container)
    expect(after).not.toContain('is-peek')
    // 不能退化成 open：那说明 leave 没接住、DWELL_DELAY 抢先把它拉开了
    expect(after).not.toContain('is-open')
  })

  it('有未读时「通知」项显示数字徽标，读完归零就消失', () => {
    useNotifyStore.getState().setUnread(3)
    const { container, rerender } = render(
      <MemoryRouter>
        <WaterDropSidebar />
      </MemoryRouter>,
    )
    expect(container.querySelector('.bm-drop-badge')?.textContent).toBe('3')

    // 页面上读完（未读数归零），徽标不该还挂着
    act(() => {
      useNotifyStore.getState().setUnread(0)
    })
    rerender(
      <MemoryRouter>
        <WaterDropSidebar />
      </MemoryRouter>,
    )
    expect(container.querySelector('.bm-drop-badge')).toBeNull()
  })

  it('面板在场时热区让位，避免边缘和面板互相触发', () => {
    const { container } = render(
      <MemoryRouter>
        <WaterDropSidebar />
      </MemoryRouter>,
    )
    const edge = container.querySelector('.bm-drop-edge') as HTMLElement
    expect(edge.className).not.toContain('is-away')

    act(() => {
      fireEvent.mouseEnter(edge)
    })
    // peek 状态由 setMode 驱动；热区这一帧还没重渲染完，用是否带 is-away 判「面板已出场」，
    // 真正的让位断言放在面板出现之后：这里先把它拉出来再查。
    act(() => {
      fireEvent.click(container.querySelector('.bm-drop') as HTMLElement)
    })
    expect(container.querySelector('.bm-drop-edge')?.className ?? '').toContain('is-away')
  })
})
