/**
 * 个人档案页 — 头像交互与文案口径（2026-12-02 花蝉定）
 *
 * 三条必须成立的：
 * 1. 头像图片本身可点，点了要打开文件选择器（不能只有「更换头像」按钮能点）。
 * 2. 类型/大小提示不常驻页面，点开选择器那一刻才出现。
 * 3. 文案是介绍性的，不是自言自语式的解释。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const user = {
  userId: 'usr_66c253c9-0027-4924-acfa-aa0f04d44f85',
  username: 'huachan',
  role: 'OWNER',
  email: 'huachan@qq.com',
  minecraftName: 'huachan',
}

const profile = {
  memberId: 'm-1',
  displayName: '花蝉',
  avatarUrl: '/api/v1/profile/avatars/av-1.png',
  bio: '',
  groupName: '服主',
  status: 'ACTIVE',
  milestones: [],
}

const plays = {
  summary: { totalSeconds: 16800, loginCount: 3, playingNow: null },
  sessions: [],
}

const uploadAvatar = vi.fn(async (_file: File) => profile)

vi.mock('../../api/modules/account', () => ({
  getMyProfile: vi.fn(async () => profile),
  getMyPlaySessions: vi.fn(async () => plays),
  getMe: vi.fn(async () => user),
  uploadAvatar: (file: File) => uploadAvatar(file),
  updateContacts: vi.fn(async () => ({})),
  sendEmailCode: vi.fn(async () => ({})),
  verifyEmailCode: vi.fn(async () => ({})),
  updateDisplayName: vi.fn(async () => ({})),
  updateMyProfile: vi.fn(async () => ({})),
}))

vi.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => user,
}))

vi.mock('../../store/authStore', () => ({
  useAuthStore: (selector: (state: { setUser: (u: unknown) => void }) => unknown) =>
    selector({ setUser: () => {} }),
}))

import { ProfilePage } from './ProfilePage'

function renderPage() {
  return render(
    <MemoryRouter>
      <ProfilePage />
    </MemoryRouter>,
  )
}

describe('ProfilePage 头像与文案', () => {
  beforeEach(() => {
    uploadAvatar.mockClear()
  })

  it('头像图片本身可点，点击后打开文件选择器', async () => {
    const { container } = renderPage()
    const avatar = await screen.findByAltText('我的头像')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(input).toBeTruthy()

    const spy = vi.spyOn(input, 'click').mockImplementation(() => {})
    fireEvent.click(avatar)
    expect(spy).toHaveBeenCalledTimes(1)
    spy.mockRestore()
  })

  it('类型与大小提示不常驻，点开选择器时才出现', async () => {
    const { container } = renderPage()
    // 初始渲染不应该有这行灰字
    expect(screen.queryByText(/PNG.*JPG.*GIF.*WebP/)).toBeNull()

    const avatar = await screen.findByAltText('我的头像')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    vi.spyOn(input, 'click').mockImplementation(() => {})
    fireEvent.click(avatar)

    await waitFor(() => {
      expect(screen.getByText(/PNG.*JPG.*GIF.*WebP/)).toBeTruthy()
    })
  })

  it('文件选择器只接受图片类型', async () => {
    const { container } = renderPage()
    await screen.findByAltText('我的头像')
    const input = container.querySelector('input[type="file"]') as HTMLInputElement
    expect(input.getAttribute('accept') ?? '').toContain('image/png')
  })

  it('页面文案是介绍性的，旧的自言自语式句子不再出现', async () => {
    renderPage()
    await screen.findByAltText('我的头像')
    expect(screen.queryByText('别人看到的你，和只有你能改的设置')).toBeNull()
    expect(screen.queryByText(/认领不是验证/)).toBeNull()
    expect(screen.getByText(/其他玩家.*看到的你|对外展示/)).toBeTruthy()
  })
})
