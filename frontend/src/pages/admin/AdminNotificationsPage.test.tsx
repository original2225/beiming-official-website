/**
 * 通知投递页的手动发通知 —— 锁住必填校验与收件人选择。
 * 契约：recipientUserIds 至少 1 人、title 2~80、body 1~2000、reason 必填。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({
  getAdminNotifications: vi.fn(),
  getAdminUsers: vi.fn(),
  createAdminNotification: vi.fn(),
}))

vi.mock('../../api/modules/admin', () => ({
  getAdminNotifications: h.getAdminNotifications,
  getAdminUsers: h.getAdminUsers,
}))
vi.mock('../../api/modules/notificationAdmin', () => ({
  createAdminNotification: h.createAdminNotification,
  NOTIFICATION_TYPES: [
    { value: 'SYSTEM', label: '系统' },
    { value: 'OPS', label: '运维' },
  ],
}))

import { AdminNotificationsPage } from './AdminNotificationsPage'

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0 }

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminNotificationsPage />
    </MemoryRouter>,
  )
}

async function openComposer() {
  renderPage()
  fireEvent.click(await screen.findByRole('button', { name: '展开' }))
  await screen.findByText('收件人（按用户名或昵称搜，最多 200 人；必须至少一个）')
}

async function pickRecipient() {
  h.getAdminUsers.mockResolvedValue({
    items: [{ id: 'u-1', username: 'chengzi', displayName: '橙子' }],
    page: 1,
    pageSize: 10,
    total: 1,
  })
  fireEvent.change(screen.getByPlaceholderText('输入用户名或昵称后回车'), {
    target: { value: '橙' },
  })
  fireEvent.click(screen.getByRole('button', { name: '搜索' }))
  fireEvent.click(await screen.findByText('橙子'))
}

beforeEach(() => {
  h.getAdminNotifications.mockReset()
  h.getAdminUsers.mockReset()
  h.createAdminNotification.mockReset()
  h.getAdminNotifications.mockResolvedValue(emptyPage)
  h.createAdminNotification.mockResolvedValue({})
})

describe('手动发通知', () => {
  it('没选收件人时拦下，不打接口', async () => {
    await openComposer()
    fireEvent.click(screen.getByRole('button', { name: /发送给 0 人/ }))

    expect(await screen.findByText('先选至少一个收件人。')).toBeTruthy()
    expect(h.createAdminNotification).not.toHaveBeenCalled()
  })

  it('标题太短时拦下', async () => {
    await openComposer()
    await pickRecipient()

    const inputs = screen.getAllByRole('textbox')
    const title = inputs.find((el) => (el as HTMLInputElement).closest('label')?.textContent?.includes('标题'))
    fireEvent.change(title!, { target: { value: '短' } })
    fireEvent.click(screen.getByRole('button', { name: /发送给 1 人/ }))

    expect(await screen.findByText('标题要 2~80 字。')).toBeTruthy()
    expect(h.createAdminNotification).not.toHaveBeenCalled()
  })

  it('原因没填时拦下', async () => {
    await openComposer()
    await pickRecipient()

    const inputs = screen.getAllByRole('textbox')
    const title = inputs.find((el) => (el as HTMLInputElement).closest('label')?.textContent?.includes('标题'))
    const body = inputs.find((el) => el.tagName === 'TEXTAREA')
    fireEvent.change(title!, { target: { value: '周末维护' } })
    fireEvent.change(body!, { target: { value: '本周六 22:00 起停机维护两小时。' } })
    fireEvent.click(screen.getByRole('button', { name: /发送给 1 人/ }))

    expect(await screen.findByText('原因必填，会进审计记录。')).toBeTruthy()
    expect(h.createAdminNotification).not.toHaveBeenCalled()
  })

  it('填齐后按契约提交，并提示发给了几人', async () => {
    await openComposer()
    await pickRecipient()

    const inputs = screen.getAllByRole('textbox')
    const title = inputs.find((el) => (el as HTMLInputElement).closest('label')?.textContent?.includes('标题'))!
    const body = inputs.find((el) => el.tagName === 'TEXTAREA')!
    const reason = screen.getByPlaceholderText('例如：周末维护公告')!
    fireEvent.change(title, { target: { value: '周末维护' } })
    fireEvent.change(body, { target: { value: '本周六 22:00 起停机维护两小时。' } })
    fireEvent.change(reason, { target: { value: '运维计划' } })

    fireEvent.click(screen.getByRole('button', { name: /发送给 1 人/ }))

    await waitFor(() => expect(h.createAdminNotification).toHaveBeenCalledTimes(1))
    expect(h.createAdminNotification).toHaveBeenCalledWith({
      title: '周末维护',
      body: '本周六 22:00 起停机维护两小时。',
      type: 'SYSTEM',
      reason: '运维计划',
      recipientUserIds: ['u-1'],
      actionUrl: undefined,
    })
    expect(await screen.findByText('已发送给 1 人。下面列表刷新后能看到投递结果。')).toBeTruthy()
  })

  it('点已选收件人可以移除', async () => {
    await openComposer()
    await pickRecipient()
    expect(screen.getByRole('button', { name: /发送给 1 人/ })).toBeTruthy()

    fireEvent.click(screen.getByTitle('点击移除'))
    expect(await screen.findByRole('button', { name: /发送给 0 人/ })).toBeTruthy()
  })
})
