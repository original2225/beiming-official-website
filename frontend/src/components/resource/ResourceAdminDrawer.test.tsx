/**
 * 资源管理抽屉 — 两条钉死今天修过的坑：
 * 1. provider 只能是 EXTERNAL_URL / CLOUDREVE_SHARE（数据库 check 约束），别退回 CLOUDREVE；
 * 2. 版本启用状态看 status === 'ENABLED'，不是 enabled 布尔（那个字段后端不给）。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const versions: Array<Record<string, unknown>> = []
const getAdminResource = vi.fn(async (..._args: unknown[]) => ({ status: 'DRAFT' }))
const listResourceVersions = vi.fn(async (..._args: unknown[]) => versions)
const createResourceVersion = vi.fn(async (..._args: unknown[]) => ({}))
const setResourceVersionEnabled = vi.fn(async (..._args: unknown[]) => ({}))
const transitionResource = vi.fn(async (..._args: unknown[]) => ({}))

vi.mock('../../api/modules/resourceAdmin', () => ({
  getAdminResource: () => getAdminResource(),
  listResourceVersions: () => listResourceVersions(),
  createResourceVersion: (id: string, payload: unknown) => createResourceVersion(id, payload),
  setResourceVersionEnabled: (id: string, vid: string, enabled: boolean, reason: string) =>
    setResourceVersionEnabled(id, vid, enabled, reason),
  transitionResource: (id: string, action: string, payload: unknown) => transitionResource(id, action, payload),
}))

import { ResourceAdminDrawer } from './ResourceAdminDrawer'

function renderDrawer() {
  return render(<ResourceAdminDrawer resourceId="res-1" onClose={() => {}} onChanged={() => {}} />)
}

describe('资源管理抽屉', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    versions.length = 0
  })

  it('版本按 status 判断启用态', async () => {
    versions.push(
      { versionId: 'v-1', versionName: 'v1.0', status: 'ENABLED' },
      { versionId: 'v-2', versionName: 'v1.1', status: 'DISABLED' },
    )
    renderDrawer()

    expect(await screen.findByText('v1.0')).toBeTruthy()
    expect(screen.getByText('已启用')).toBeTruthy()
    expect(screen.getByText('已停用')).toBeTruthy()
  })

  it('加版本默认 provider 用数据库允许的 EXTERNAL_URL', async () => {
    renderDrawer()
    await screen.findByText('当前状态：草稿')

    fireEvent.change(screen.getByPlaceholderText(/补齐版本/), { target: { value: '验收：加版本' } })
    fireEvent.change(screen.getByPlaceholderText(/版本号/), { target: { value: 'v3.0' } })
    fireEvent.change(screen.getByPlaceholderText(/下载地址/), { target: { value: 'https://example.test/a.zip' } })
    fireEvent.click(screen.getByRole('button', { name: '添加版本' }))

    await waitFor(() => expect(createResourceVersion).toHaveBeenCalledTimes(1))
    const payload = createResourceVersion.mock.calls[0][1] as Record<string, unknown>
    expect(payload.provider).toBe('EXTERNAL_URL')
    expect(payload.versionName).toBe('v3.0')
  })
})
