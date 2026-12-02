/**
 * 顶栏交互全量测试 — 覆盖 4 个分组 + 6 个二级入口 + CTA + 账户入口。
 *
 * 为什么要有这份测试：2026-12-01 花蝉报「除了入服之外的按钮都无法交互」，
 * 我当时只手动点了「入服」就宣布修好，剩下三个分组从没验过。
 * 顶栏只有 4 个分组，手动点一遍的成本远低于一轮来回，以后这里必须全绿才算改完。
 *
 * 判据不依赖 CSS 计算：jsdom 不做布局，`toBeVisible` 对 hidden/block 不可靠，
 * 所以直接读面板的 className 里有没有 block。
 */

import { describe, expect, it, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { PublicNav } from './PublicNav'
import { useAuthStore } from '../../store/authStore'

/** 顶栏分组的期望结构 —— 写死在这，改导航结构时这里会红，提醒同步测试。 */
const GROUPS = [
  { label: '入服', items: [['服务器状态', '/status'], ['新手指南', '/guides']] },
  { label: '社区', items: [['社区板块', '/community'], ['成员名录', '/members']] },
  { label: '内容', items: [['公告', '/announcements'], ['更新日志', '/changelog'], ['活动', '/activities'], ['日历', '/calendar']] },
  { label: '资源', items: [['资源下载', '/resources'], ['素材库', '/materials']] },
] as const

function renderNav() {
  return render(
    <MemoryRouter initialEntries={['/']}>
      <PublicNav />
    </MemoryRouter>,
  )
}

/** 取分组按钮（顶栏里按钮文字精确等于分组名）。 */
function groupButton(label: string) {
  return screen.getAllByRole('button').find((b) => b.textContent?.trim() === label)!
}

/** 取分组的下拉面板：按钮的父节点里那个 absolute div。 */
function panelOf(label: string) {
  const btn = groupButton(label)
  return btn.parentElement!.querySelector('div.absolute') as HTMLElement
}

function isOpen(label: string) {
  // 不能用 includes('block')：面板默认类里就带着 group-hover:block / group-focus-within:block，
  // 子串匹配永远为真（第一版测试 8 条全红就是栽在这）。必须按空格切 token 精确比对。
  return panelOf(label).className.split(/\s+/).includes('block')
}

beforeEach(() => {
  useAuthStore.setState({ token: null, user: null, isAuthenticated: false })
})

describe('顶栏分组', () => {
  it('四个分组都渲染出来', () => {
    renderNav()
    for (const g of GROUPS) {
      expect(groupButton(g.label)).toBeTruthy()
    }
  })

  it.each(GROUPS.map((g) => [g.label] as const))('点击「%s」能展开它的下拉', (label) => {
    renderNav()
    expect(isOpen(label)).toBe(false)
    fireEvent.click(groupButton(label))
    expect(isOpen(label)).toBe(true)
  })

  it.each(GROUPS.map((g) => [g.label] as const))('「%s」的下拉项 href 正确且都能点到', (label) => {
    renderNav()
    fireEvent.click(groupButton(label))
    const expected = GROUPS.find((g) => g.label === label)!.items
    const anchors = [...panelOf(label).querySelectorAll('a')]
    expect(anchors.map((a) => a.textContent?.trim())).toEqual(expected.map(([text]) => text))
    expect(anchors.map((a) => a.getAttribute('href'))).toEqual(expected.map(([, href]) => href))
  })

  it.each(GROUPS.map((g) => [g.label] as const))('悬停「%s」也能展开（不点也能用）', (label) => {
    renderNav()
    fireEvent.pointerEnter(groupButton(label).parentElement!)
    expect(isOpen(label)).toBe(true)
  })

  it('悬停 A 再点 B，只有 B 打开，不会两个一起开', () => {
    renderNav()
    fireEvent.pointerEnter(groupButton('社区').parentElement!)
    expect(isOpen('社区')).toBe(true)
    fireEvent.click(groupButton('资源'))
    expect(isOpen('资源')).toBe(true)
    expect(isOpen('社区')).toBe(false)
  })

  it('指针移出分组后收起', () => {
    renderNav()
    fireEvent.pointerEnter(groupButton('社区').parentElement!)
    expect(isOpen('社区')).toBe(true)
    fireEvent.pointerLeave(groupButton('社区').parentElement!)
    expect(isOpen('社区')).toBe(false)
  })

  it('点开另一个分组时前一个自动收起', () => {
    renderNav()
    fireEvent.click(groupButton('社区'))
    expect(isOpen('社区')).toBe(true)
    fireEvent.click(groupButton('资源'))
    expect(isOpen('资源')).toBe(true)
    expect(isOpen('社区')).toBe(false)
  })

  it('点已展开的分组不会把它关掉（真实鼠标必然先悬停再按下）', () => {
    renderNav()
    // 真实操作顺序：鼠标移上去 → onPointerEnter 展开 → 按下 → onClick
    fireEvent.pointerEnter(groupButton('内容').parentElement!)
    expect(isOpen('内容')).toBe(true)
    fireEvent.click(groupButton('内容'))
    // 这里必须是 true。之前 onClick 做 toggle，按下就把刚展开的关掉，
    // 用户看到「下拉闪一下」，报的就是「按钮点不了」。
    expect(isOpen('内容')).toBe(true)
  })

  it('点页面别处会把展开的分组收起来', () => {
    renderNav()
    fireEvent.click(groupButton('社区'))
    expect(isOpen('社区')).toBe(true)
    fireEvent.pointerDown(document.body)
    expect(isOpen('社区')).toBe(false)
  })

  it('点导航内部不会误关掉刚展开的面板', () => {
    renderNav()
    fireEvent.click(groupButton('社区'))
    fireEvent.pointerDown(groupButton('社区'))
    expect(isOpen('社区')).toBe(true)
  })
})

describe('账户区', () => {
  it('「进入服务器」指向状态页', () => {
    renderNav()
    const cta = screen.getAllByRole('link').find((a) => a.textContent?.trim() === '进入服务器')!
    expect(cta.getAttribute('href')).toBe('/status')
  })

  it('未登录时账户区给的是登录按钮，不是用户中心链接', () => {
    renderNav()
    expect(screen.queryByRole('link', { name: /用户中心/ })).toBeNull()
    // AuthBook 弹层里也有「登录」tab，用 getByRole(name) 会撞名，这里按文字精确找。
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
    // 账户入口是按钮。原来是指向 /me/profile 的链接，点一下就离开当前页了。
    const trigger = screen.getByRole('button', { name: /tester/ })
    expect(trigger.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(trigger)
    expect(trigger.getAttribute('aria-expanded')).toBe('true')

    // 面板里一眼要看到 ID、邮箱、身份，外加三个动作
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
 *
 * jsdom 不做布局，验不到「滚动后 top 是不是 0」，所以断言的是决定定位的类名：
 * sticky 变体必须是 sticky + top-0，且不能再带 relative（position 只能有一个来源）。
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
