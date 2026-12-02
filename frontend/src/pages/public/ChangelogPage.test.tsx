/**
 * 更新日志列表页 —— 类型筛选只在接口有数据时出现，空数据必须落在具体空态上。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const items = [
  {
    releaseId: 'r-1',
    slug: 'v1-2-0',
    versionName: 'v1.2.0',
    title: '十二月版本更新',
    summary: '新增活动报名与日历同步。',
    type: 'SERVER_VERSION',
    releasedAt: '2026-12-01T09:00:00+08:00',
    groups: [{ groupId: 'g-1', type: 'ADDED', title: '新增' }],
  },
]

const getChangelogReleases = vi.fn(async (_params?: Record<string, unknown>) => ({
  items,
  page: 1,
  pageSize: 12,
  total: items.length,
}))

vi.mock('../../api/modules/public', () => ({
  getChangelogReleases: (params?: Record<string, unknown>) => getChangelogReleases(params),
}))

import { ChangelogPage } from './ChangelogPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <ChangelogPage />
    </MemoryRouter>,
  )
}

describe('更新日志页', () => {
  beforeEach(() => {
    getChangelogReleases.mockResolvedValue({ items, page: 1, pageSize: 12, total: items.length })
  })

  it('加载完成后渲染版本号、标题与类型筛选', async () => {
    renderPage()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('更新日志')
    expect(await screen.findByText('十二月版本更新')).toBeTruthy()
    expect(screen.getByText('v1.2.0')).toBeTruthy()
    expect(screen.getByRole('group', { name: '按发布类型筛选' })).toBeTruthy()
  })

  it('没有更新记录时渲染「暂无更新记录」空态', async () => {
    getChangelogReleases.mockResolvedValue({ items: [], page: 1, pageSize: 12, total: 0 })
    renderPage()
    expect(await screen.findByText('暂无更新记录')).toBeTruthy()
  })
})
