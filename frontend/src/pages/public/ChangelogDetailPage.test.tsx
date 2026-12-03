/**
 * 更新日志详情页 —— 验证版本元信息与变更分组都能读出来，空记录落到具体空态。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { ApiError } from '../../types/api'

const release = {
  releaseId: 'r-1',
  versionName: 'v1.2.0',
  title: '十二月版本更新',
  type: 'SERVER_VERSION',
  impactLevel: 'MEDIUM',
  releasedAt: '2026-12-01T09:00:00+08:00',
  body: '## 升级说明\n\n本次更新需要重启服务端。',
  groups: [
    {
      type: 'ADDED',
      items: [{ title: '活动报名', description: '支持在活动页直接报名。', severity: 'MINOR', component: 'activity' }],
    },
  ],
}

const getChangelogRelease = vi.fn(async (_id: string): Promise<unknown> => release)
const getChangelogReleases = vi.fn(async (_params?: Record<string, unknown>) => ({
  items: [{ releaseId: 'r-1', versionName: 'v1.2.0', title: '十二月版本更新' }],
  page: 1,
  pageSize: 100,
  total: 1,
}))

vi.mock('../../api/modules/public', () => ({
  getChangelogRelease: (id: string) => getChangelogRelease(id),
  getChangelogReleases: (params?: Record<string, unknown>) => getChangelogReleases(params),
}))

import { ChangelogDetailPage } from './ChangelogDetailPage'

function renderPage() {
  return render(
    <MemoryRouter initialEntries={['/changelog/r-1']}>
      <Routes>
        <Route path="/changelog/:id" element={<ChangelogDetailPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('更新日志详情页', () => {
  beforeEach(() => {
    getChangelogRelease.mockResolvedValue(release)
  })

  it('加载后渲染版本标题、正文标题与变更分组', async () => {
    renderPage()
    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('十二月版本更新')
    expect(screen.getByRole('heading', { level: 2, name: '升级说明' })).toBeTruthy()
    expect(screen.getByText('活动报名')).toBeTruthy()
    expect(screen.getByText('新增')).toBeTruthy()
  })

  it('没有任何说明时渲染「暂无更新说明」空态', async () => {
    getChangelogRelease.mockResolvedValue({ releaseId: 'r-empty', title: '空版本' })
    renderPage()
    expect(await screen.findByText('暂无更新说明')).toBeTruthy()
  })

  it('版本不存在或未公开（404/49300）给专门文案，并保留重试入口', async () => {
    getChangelogRelease.mockRejectedValueOnce(new ApiError(49300, 'changelog release not found'))
    renderPage()

    expect(await screen.findByText('这个版本不存在，或者还没有公开。')).toBeTruthy()
    expect(screen.getByRole('button', { name: '重试' })).toBeTruthy()
    // 失败时不能把标题区留在页面上
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull()
  })

  it('相邻版本列表取不到时详情照常显示，只是不渲染相邻导航', async () => {
    getChangelogReleases.mockRejectedValueOnce(new ApiError(500, 'boom'))
    renderPage()

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain('十二月版本更新')
    expect(screen.getByText('活动报名')).toBeTruthy()
    expect(screen.queryByRole('navigation', { name: '相邻内容' })).toBeNull()
  })
})
