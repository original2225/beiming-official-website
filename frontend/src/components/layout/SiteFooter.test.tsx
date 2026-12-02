/**
 * 页脚（2026-12-02）：顶栏改成六项直达后，二级页靠它可达。
 * 这份测试守的是「一个入口都不许丢」——加页面时忘了挂页脚，这里会红。
 */
import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { SiteFooter } from './SiteFooter'

const EXPECTED = [
  ['服务器状态', '/status'],
  ['新手指南', '/guides'],
  ['社区板块', '/community'],
  ['成员名录', '/members'],
  ['公告', '/announcements'],
  ['更新日志', '/changelog'],
  ['活动', '/activities'],
  ['日历', '/calendar'],
  ['资源下载', '/resources'],
  ['素材库', '/materials'],
] as const

describe('SiteFooter', () => {
  it('二级页入口一个不少，href 正确', () => {
    render(<MemoryRouter><SiteFooter /></MemoryRouter>)
    for (const [label, href] of EXPECTED) {
      const link = screen.getAllByRole('link').find((a) => a.textContent?.trim() === label)
      expect(link, `页脚缺少 ${label}`).toBeTruthy()
      expect(link!.getAttribute('href')).toBe(href)
    }
  })

  it('四列标题都在', () => {
    render(<MemoryRouter><SiteFooter /></MemoryRouter>)
    for (const title of ['入服', '社区', '内容', '资源']) {
      expect(screen.getByText(title)).toBeTruthy()
    }
  })
})
