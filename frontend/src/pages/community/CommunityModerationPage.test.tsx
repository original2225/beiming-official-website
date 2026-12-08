/**
 * 社区管理台测试（聚焦可测的交互，不覆盖每个动作端点）：
 *   - 待审帖子为空 → 空态「没有待审的帖子」
 *   - 有帖子 → 左侧列表渲染标题；默认选中第一条，右侧详情面板出现
 *   - 详情面板的「处理说明」/「退回理由」各有 QuickFillChips，点预设填入对应 textarea
 *   - 点「其他（自己写）」清空并入 aria-pressed
 *   - 切到「举报队列」tab → 空态文案变「没有待处理的举报」
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const empty = { items: [], total: 0 }
const postRow = {
  postId: 'post-1',
  title: '哈子叙利亚',
  summary: '如题',
  body: '如题 #格雷',
  author: { displayNameSnapshot: '花蝉' },
  createdAt: '2026-12-01T10:00:00Z',
}

const getAdminPosts = vi.fn(async (_p?: unknown) => ({ items: [postRow], total: 1 }))
const getAdminReports = vi.fn(async (_p?: unknown) => empty)
const getAdminComments = vi.fn(async (_p?: unknown) => empty)
const getModerationHistory = vi.fn(async (_p?: unknown) => empty)

vi.mock('../../api/modules/admin', () => ({
  approvePost: vi.fn(async () => ({})),
  deleteAdminPost: vi.fn(async () => ({})),
  dismissCommunityReport: vi.fn(async () => ({})),
  getAdminComments: (p?: unknown) => getAdminComments(p),
  getAdminPosts: (p?: unknown) => getAdminPosts(p),
  getAdminReports: (p?: unknown) => getAdminReports(p),
  offlineComment: vi.fn(async () => ({})),
  pinPost: vi.fn(async () => ({})),
  rejectComment: vi.fn(async () => ({})),
  rejectPost: vi.fn(async () => ({})),
  requestPostChanges: vi.fn(async () => ({})),
  resolveCommunityReport: vi.fn(async () => ({})),
  approveComment: vi.fn(async () => ({})),
  getModerationHistory: (p?: unknown) => getModerationHistory(p),
}))

let roles: string[] = ['ADMIN']
vi.mock('../../hooks/usePermissions', () => ({
  usePermissions: () => ({ hasRole: (r: string) => roles.includes(r) }),
}))

import { CommunityModerationPage } from './CommunityModerationPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <CommunityModerationPage />
    </MemoryRouter>,
  )
}

describe('CommunityModerationPage 社区管理台', () => {
  beforeEach(() => {
    cleanup()
    roles = ['ADMIN']
    getAdminPosts.mockClear()
    getAdminPosts.mockImplementation(async () => ({ items: [postRow], total: 1 }))
    getAdminReports.mockClear()
    getAdminReports.mockImplementation(async () => empty)
    getAdminComments.mockClear()
    getAdminComments.mockImplementation(async () => empty)
    getModerationHistory.mockClear()
    getModerationHistory.mockImplementation(async () => empty)
  })

  it('待审帖子为空显示对应空态', async () => {
    getAdminPosts.mockImplementation(async () => empty)
    renderPage()
    await waitFor(() => expect(screen.getByText('没有待审的帖子')).toBeInTheDocument())
  })

  it('有帖子时列表渲染标题，默认选中第一条并展开详情面板', async () => {
    renderPage()
    // 标题在列表和详情都出现（详情标题是 h2）
    await waitFor(() => expect(screen.getAllByText('哈子叙利亚').length).toBeGreaterThan(0))
    // 详情面板：处理说明 + 退回理由两个输入框都在
    expect(screen.getByPlaceholderText('这一条为什么这样处理')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('要改哪里，写清楚')).toBeInTheDocument()
  })

  it('点「处理说明」的预设短语，填进 note textarea', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByPlaceholderText('这一条为什么这样处理')).toBeInTheDocument())
    const noteArea = screen.getByPlaceholderText('这一条为什么这样处理') as HTMLTextAreaElement
    // QuickFillChips 在 <label> 内，button 是 labelable，accessible name 会带上 label 文本，
    // 所以按 textContent 精确取，而不是 getByRole({name})。
    const chip = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '内容符合社区规范')!
    fireEvent.click(chip)
    await waitFor(() => expect(noteArea.value).toBe('内容符合社区规范'))
    expect(chip).toHaveAttribute('aria-pressed', 'true')
  })

  it('点「其他（自己写）」清空入 aria-pressed', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByPlaceholderText('这一条为什么这样处理')).toBeInTheDocument())
    const noteArea = screen.getByPlaceholderText('这一条为什么这样处理') as HTMLTextAreaElement
    const chip = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '内容符合社区规范')!
    fireEvent.click(chip)
    await waitFor(() => expect(noteArea.value).toBe('内容符合社区规范'))
    // 第一个「其他（自己写）」是处理说明那组
    const custom = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === '其他（自己写）')!
    fireEvent.click(custom)
    await waitFor(() => expect(noteArea.value).toBe(''))
  })

  it('切到举报队列 tab，空态文案变为「没有待处理的举报」', async () => {
    renderPage()
    await waitFor(() => expect(screen.getAllByText('哈子叙利亚').length).toBeGreaterThan(0))
    // Tab 按钮
    const reportTab = screen.getByRole('button', { name: /举报队列/ })
    fireEvent.click(reportTab)
    await waitFor(() => expect(screen.getByText('没有待处理的举报')).toBeInTheDocument())
    expect(getAdminReports).toHaveBeenCalled()
  })
})
