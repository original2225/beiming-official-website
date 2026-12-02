/**
 * 顶栏 —— 2026-12-02 花蝉改了口径：
 *   「这些按钮无法顺利交互，我希望可以和没登录的首页一样直接点击就能交互而不是展开」
 *   「进入服务器的红色按钮完全没必要」
 *
 * 所以一级导航从「4 个悬停/点击展开的分组 + 1 个首页链接」改成**六项全部直达**：
 * 点一下就是一次路由跳转，没有 button、没有下拉、没有 CTA。
 * 原来藏在下拉里的二级页由页脚 SiteFooter 承接。
 */

import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PublicNav } from './PublicNav'
import { useAuthStore } from '../../store/authStore'

/** 六项一级导航：顺序与 href 都写死在这，改结构时这里会红，提醒同步。 */
const LINKS = [
  ['首页', '/'],
  ['服务器状态', '/status'],
  ['社区', '/community'],
  ['成员名录', '/members'],
  ['指南', '/guides'],
  ['资源', '/resources'],
] as const

function renderNav() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <PublicNav />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  useAuthStore.setState({ token: null, user: null, isAuthenticated: false })
})

describe('顶栏一级导航', () => {
  it('六项都渲染成链接，href 正确', () => {
    const { container } = renderNav()
    const nav = container.querySelector('nav.bm-nav')!
    for (const [label, href] of LINKS) {
      const hit = [...nav.querySelectorAll('a')].find((a) => a.textContent?.trim() === label)
      expect(hit, `缺少导航项 ${label}`).toBeTruthy()
      expect(hit!.getAttribute('href')).toBe(href)
    }
  })

  it('每一项都是链接：没有下拉按钮，也没有 aria-haspopup', () => {
    const { container } = renderNav()
    const nav = container.querySelector('nav.bm-nav')!
    expect(nav.querySelectorAll('[aria-haspopup="true"]').length).toBe(0)
    const labels = [...nav.querySelectorAll('button')].map((b) => b.textContent?.trim())
    expect(labels).not.toContain('入服')
    expect(labels).not.toContain('社区')
    expect(labels).not.toContain('内容')
    expect(labels).not.toContain('资源')
  })

  it('「进入服务器」按钮已移除', () => {
    renderNav()
    expect(screen.queryByText('进入服务器')).toBeNull()
  })

  it('点导航项不产生下拉面板', () => {
    renderNav()
    const guide = [...document.querySelectorAll('nav a')].find((a) => a.textContent?.trim() === '指南')!
    fireEvent.click(guide)
    expect(guide.getAttribute('href')).toBe('/guides')
    expect(document.querySelector('[role="menu"]')).toBeNull()
  })
})

describe('账户区', () => {
  it('未登录时账户区给的是登录按钮，不是用户中心链接', () => {
    renderNav()
    expect(screen.queryByRole('link', { name: /用户中心/ })).toBeNull()
    expect(screen.getAllByRole('button').some((b) => b.textContent?.trim() === '登录')).toBe(true)
  })

  it('登录后点头像展开账户下拉，而不是直接跳个人档案', () => {
    useAuthStore.setState({
      token: 't',
      user: {
        userId: 'u1',
        username: 'tester',
        role: 'USER',
        permissions: [],
        email: '12345678@qq.com',
        emailVerified: true,
      },
      isAuthenticated: true,
    })
    renderNav()
    const trigger = screen.getByRole('button', { name: /tester/ })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    const menu = screen.getByRole('menu')
    expect(menu.textContent).toContain('u1')
    expect(menu.textContent).toContain('12345678@qq.com')
    expect(menu.textContent).toContain('玩家')
    expect(menu.textContent).toContain('修改个人信息')
    expect(menu.textContent).toContain('退出登录')
    expect(menu.textContent).toContain('切换账号')
  })
})

/**
 * 顶栏定位（2026-12-02 花蝉：登录态滚动时顶栏跟着滚走，要和未登录首页一致）。
 * jsdom 不做布局，验不到「滚动后 top 是不是 0」，所以断言决定定位的类名。
 */
describe('PublicNav 定位口径', () => {
  it('sticky 变体会把顶栏钉在顶部', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <PublicNav sticky />
      </MemoryRouter>,
    )
    const nav = container.querySelector('nav.bm-nav')!
    expect(nav.className).toContain('sticky')
    expect(nav.className).toContain('top-0')
    expect(nav.className).not.toContain('relative')
    expect(nav.className).not.toContain('fixed')
  })

  it('默认变体保持文档流里的 relative，不受 sticky 影响', () => {
    const { container } = render(
      <MemoryRouter initialEntries={['/']}>
        <PublicNav />
      </MemoryRouter>,
    )
    const nav = container.querySelector('nav.bm-nav')!
    expect(nav.className).toContain('relative')
    expect(nav.className).not.toContain('sticky')
  })
})

/**
 * 移动端抽屉（2026-12-02）：375px 下六项原本要横滑才看得全（实测内容宽 646px / 视口 375px），
 * 现在收进汉堡里。jsdom 不做媒体查询，验的是「按钮在、点了六项出来、换页会收」。
 */
describe('移动端抽屉', () => {
  it('顶栏有菜单按钮，默认收起', () => {
    renderNav()
    const toggle = screen.getByRole('button', { name: '打开导航菜单' })
    expect(toggle.getAttribute('aria-expanded')).toBe('false')
    expect(document.getElementById('bm-mobile-drawer')).toBeNull()
  })

  it('点开后六项竖排都在抽屉里，再点收起', () => {
    renderNav()
    fireEvent.click(screen.getByRole('button', { name: '打开导航菜单' }))
    const drawer = document.getElementById('bm-mobile-drawer')!
    expect(drawer).toBeTruthy()
    for (const [label] of LINKS) {
      expect([...drawer.querySelectorAll('a')].some((a) => a.textContent?.includes(label))).toBe(true)
    }
    fireEvent.click(screen.getByRole('button', { name: '关闭导航菜单' }))
    expect(document.getElementById('bm-mobile-drawer')).toBeNull()
  })
})
