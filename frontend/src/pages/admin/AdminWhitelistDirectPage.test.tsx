/**
 * 白名单录入页测试：
 *   - 游戏昵称为空时本地拦截，不发请求
 *   - 默认 serverType=MODPACK、platform=OFFLINE，切换按钮能改 serverType
 *   - 成功录入 → 显示 applicationId，且玩家信息字段清空（方便连着录下一个）
 *   - APPROVAL_BLOCKED → 提示转「入服审核跟进」，不当成功
 *   - 请求体用 trim 后的值，可空字段 trim 后为空则不下发
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const directEntryWhitelist = vi.fn(async (_body: Record<string, unknown>) => ({
  applicationId: 'wl-direct-1',
  status: 'APPROVED',
  profileActivation: { status: 'ACTIVE' },
}))

vi.mock('../../api/modules/admin', () => ({
  directEntryWhitelist: (body: Record<string, unknown>) => directEntryWhitelist(body),
}))

import { AdminWhitelistDirectPage } from './AdminWhitelistDirectPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminWhitelistDirectPage />
    </MemoryRouter>,
  )
}

describe('AdminWhitelistDirectPage 白名单录入', () => {
  beforeEach(() => {
    cleanup()
    directEntryWhitelist.mockClear()
    directEntryWhitelist.mockImplementation(async () => ({
      applicationId: 'wl-direct-1',
      status: 'APPROVED',
      profileActivation: { status: 'ACTIVE' },
    }))
  })

  it('游戏昵称为空时本地拦截，不发请求', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: '确认录入' }))
    await waitFor(() => expect(screen.getByText('游戏昵称必须填——白名单要能对上具体的人')).toBeInTheDocument())
    expect(directEntryWhitelist).not.toHaveBeenCalled()
  })

  it('成功录入显示 applicationId，并清空玩家信息', async () => {
    renderPage()
    const nameInput = screen.getByPlaceholderText('例如 Steve') as HTMLInputElement
    fireEvent.change(nameInput, { target: { value: '  Steve_01  ' } })
    fireEvent.click(screen.getByRole('button', { name: '确认录入' }))
    await waitFor(() => expect(directEntryWhitelist).toHaveBeenCalledTimes(1))

    const body = directEntryWhitelist.mock.calls[0][0]
    expect(body.minecraftName).toBe('Steve_01') // trim
    expect(body.serverType).toBe('MODPACK') // 默认
    expect(body.minecraftPlatform).toBe('OFFLINE') // 默认
    // 可空字段留空 → trim 后为空 → 不下发
    expect(body.displayName).toBeUndefined()
    expect(body.qqGroupNickname).toBeUndefined()

    await waitFor(() => expect(screen.getByText(/已录入：wl-direct-1/)).toBeInTheDocument())
    expect(nameInput.value).toBe('') // 录入后清空，方便连着录
  })

  it('APPROVAL_BLOCKED 时提示转入服审核跟进，不显示成功色', async () => {
    directEntryWhitelist.mockImplementation(async () => ({
      applicationId: 'wl-blocked-1',
      status: 'APPROVAL_BLOCKED',
      profileActivation: { status: 'FAILED' },
    }))
    renderPage()
    fireEvent.change(screen.getByPlaceholderText('例如 Steve'), { target: { value: 'Steve_01' } })
    fireEvent.click(screen.getByRole('button', { name: '确认录入' }))
    await waitFor(() => expect(screen.getByText(/已转入待处理，请到入服审核跟进/)).toBeInTheDocument())
  })

  it('切换「原版生电服」后 serverType 跟着变', async () => {
    renderPage()
    fireEvent.click(screen.getByRole('button', { name: '原版生电服' }))
    fireEvent.change(screen.getByPlaceholderText('例如 Steve'), { target: { value: 'Steve_01' } })
    fireEvent.click(screen.getByRole('button', { name: '确认录入' }))
    await waitFor(() => expect(directEntryWhitelist).toHaveBeenCalledTimes(1))
    expect(directEntryWhitelist.mock.calls[0][0].serverType).toBe('SURVIVAL')
  })
})
