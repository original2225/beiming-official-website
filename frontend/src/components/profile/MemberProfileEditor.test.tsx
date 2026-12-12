/**
 * 成员档案编辑器 — 里程碑提交格式、空日期拦截、组别管理。
 *
 * 后端 `requiredInstant` 走 `Instant.parse`，只认 `2026-12-06T00:00:00Z`
 * 这种完整串；日期框给的是 `yyyy-MM-dd`，所以提交时必须补时间。
 * 这条用例就是钉住这个转换，别再退回裸日期。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'

const getAdminMember = vi.fn(async (..._args: unknown[]) => ({
  memberId: 'member-1',
  userId: 'u-1',
  displayNameSnapshot: '花蝉',
  bio: '哦吼吼我是花蝉',
  groupId: '',
  visibility: 'PUBLIC',
  status: 'ACTIVE',
  adminNote: '',
  reviewDirection: null,
  modpackTags: [],
  milestones: [],
  works: [],
}))
const getAdminMemberGroups = vi.fn(async (..._args: unknown[]) => ({ items: [] }))
const replaceMemberMilestones = vi.fn(async (..._args: unknown[]) => ({}))
const replaceMemberWorks = vi.fn(async (..._args: unknown[]) => ({}))
const updateAdminMember = vi.fn(async (..._args: unknown[]) => ({}))
const updateAdminMemberStatus = vi.fn(async (..._args: unknown[]) => ({}))
const getMemberAuditLogs = vi.fn(async (..._args: unknown[]) => ({ items: [] }))
const createMemberGroup = vi.fn(async (..._args: unknown[]) => ({ id: 'g-1', name: '建筑师' }))
const updateMemberGroup = vi.fn(async (..._args: unknown[]) => ({}))
const archiveMemberGroup = vi.fn(async (..._args: unknown[]) => ({}))

vi.mock('../../api/modules/profileAdmin', () => ({
  getAdminMember: () => getAdminMember(),
  getAdminMemberGroups: () => getAdminMemberGroups(),
  replaceMemberMilestones: (id: string, items: unknown, reason: string) =>
    replaceMemberMilestones(id, items, reason),
  replaceMemberWorks: (id: string, items: unknown, reason: string) => replaceMemberWorks(id, items, reason),
  updateAdminMember: (id: string, body: unknown) => updateAdminMember(id, body),
  updateAdminMemberStatus: (id: string, body: unknown) => updateAdminMemberStatus(id, body),
  getMemberAuditLogs: () => getMemberAuditLogs(),
  createMemberGroup: (body: unknown) => createMemberGroup(body),
  updateMemberGroup: (id: string, body: unknown) => updateMemberGroup(id, body),
  archiveMemberGroup: (id: string, body: unknown) => archiveMemberGroup(id, body),
}))

import { MemberProfileEditor } from './MemberProfileEditor'

function renderEditor() {
  return render(<MemberProfileEditor memberId="member-1" onClose={() => {}} onSaved={() => {}} />)
}

/** 理由改成预设按钮组后，自造理由要先点「其他」，输入框才出现 */
function pickCustomReason(text: string) {
  fireEvent.click(screen.getByRole('button', { name: '其他' }))
  fireEvent.change(screen.getByPlaceholderText(/具体原因/), { target: { value: text } })
}

async function switchToMilestones() {
  await screen.findByText('编辑成员档案')
  fireEvent.click(screen.getByRole('button', { name: '里程碑' }))
}

describe('成员档案编辑器', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('里程碑日期补成完整 ISO 时间再提交', async () => {
    renderEditor()
    await switchToMilestones()

    fireEvent.click(screen.getByRole('button', { name: '新增一条' }))
    fireEvent.change(screen.getByPlaceholderText('标题（2~60 字）'), { target: { value: '加入北冥' } })
    fireEvent.change(screen.getByPlaceholderText('说明'), { target: { value: '第一座小屋盖在河边。' } })
    pickCustomReason('验收:补一条')

    const date = document.querySelector('input[type="date"]') as HTMLInputElement
    fireEvent.change(date, { target: { value: '2026-12-06' } })

    fireEvent.click(screen.getByRole('button', { name: '保存里程碑' }))

    await waitFor(() => expect(replaceMemberMilestones).toHaveBeenCalledTimes(1))
    const [, items, reason] = replaceMemberMilestones.mock.calls[0]
    expect(reason).toBe('验收:补一条')
    expect((items as { happenedAt: string }[])[0].happenedAt).toBe('2026-12-06T00:00:00Z')
  })

  it('没选日期就不发请求', async () => {
    renderEditor()
    await switchToMilestones()

    fireEvent.click(screen.getByRole('button', { name: '新增一条' }))
    fireEvent.change(screen.getByPlaceholderText('标题（2~60 字）'), { target: { value: '加入北冥' } })
    pickCustomReason('验收:补一条')
    fireEvent.click(screen.getByRole('button', { name: '保存里程碑' }))

    expect(await screen.findByText('每条里程碑都要选日期')).toBeTruthy()
    expect(replaceMemberMilestones).not.toHaveBeenCalled()
  })

  it('点预设按钮就直接拿它当理由', async () => {
    renderEditor()
    await screen.findByText('编辑成员档案')

    fireEvent.click(screen.getByRole('button', { name: '状态变更' }))
    // 没有出现自由输入框，说明走的是预设
    expect(screen.queryByPlaceholderText(/具体原因/)).toBeNull()
    expect(screen.getByRole('button', { name: '状态变更' }).className).toContain('text-indigo')
  })

  it('新建组别带上操作理由', async () => {
    renderEditor()
    await screen.findByText('编辑成员档案')

    pickCustomReason('验收:建组')
    fireEvent.click(screen.getByRole('button', { name: '管理' }))
    fireEvent.change(screen.getByPlaceholderText('新组名'), { target: { value: '建筑师' } })
    fireEvent.click(screen.getByRole('button', { name: '新建' }))

    await waitFor(() => expect(createMemberGroup).toHaveBeenCalledTimes(1))
    expect(createMemberGroup.mock.calls[0][0]).toEqual({ name: '建筑师', reason: '验收:建组' })
  })
})
