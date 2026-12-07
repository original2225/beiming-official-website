/**
 * 成员名录页 — 真实接口字段（group 是对象、minecraftId 是游戏名）、
 * 搜索/排序触发重新请求、空态分「无结果」与「还没档案」、错误态可重试、分页。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { StationMenuProvider } from '../../components/context-menu/StationMenu'

const members = [
  {
    memberId: 'member-1',
    displayName: '落影',
    minecraftName: 'Steve',
    groupName: '建筑师',
    status: 'ACTIVE',
    joinedAt: '2026-03-01T10:00:00Z',
    bio: '喜欢红石和建筑。',
  },
]

const getMembers = vi.fn(async (_params?: Record<string, unknown>) => ({
  items: members,
  page: 1,
  pageSize: 20,
  total: members.length,
}))

const getMemberGroups = vi.fn(async () => [] as Array<{ groupId: string; name: string; memberCount: number }>)

vi.mock('../../api/modules/public', () => ({
  getMembers: (params?: Record<string, unknown>) => getMembers(params),
  getMemberGroups: () => getMemberGroups(),
}))

import { MemberListPage } from './MemberListPage'

function renderPage() {
  return render(
    <StationMenuProvider>
      <MemoryRouter>
        <MemberListPage />
      </MemoryRouter>
    </StationMenuProvider>,
  )
}

describe('成员名录页', () => {
  beforeEach(() => {
    getMembers.mockClear()
    getMemberGroups.mockClear()
    getMemberGroups.mockResolvedValue([])
    getMembers.mockResolvedValue({ items: members, page: 1, pageSize: 20, total: members.length })
  })

  it('渲染成员、游戏 ID、成员组与总数', async () => {
    renderPage()
    expect(await screen.findByText('落影')).toBeTruthy()
    expect(screen.getByText('Steve')).toBeTruthy()
    expect(screen.getByText('建筑师')).toBeTruthy()
    expect(screen.getByText('共 1 位公开成员')).toBeTruthy()
  })

  it('没有公开档案时给出建档说明，而不是只说「暂无数据」', async () => {
    getMembers.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    renderPage()
    expect(await screen.findByText('还没有公开的成员档案')).toBeTruthy()
    expect(screen.getByText(/通过白名单审核并激活后建立/)).toBeTruthy()
  })

  it('搜索会把 keyword 带进请求，无结果时提示换关键词', async () => {
    getMembers.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    renderPage()

    fireEvent.change(screen.getByLabelText('搜索成员'), { target: { value: '不存在的人' } })
    fireEvent.click(screen.getByRole('button', { name: /搜索/ }))

    await waitFor(() => {
      expect(getMembers).toHaveBeenLastCalledWith(
        expect.objectContaining({ keyword: '不存在的人', page: 1 }),
      )
    })
    expect(await screen.findByText('没有匹配的成员')).toBeTruthy()
    expect(screen.getByText(/换个关键词/)).toBeTruthy()
  })

  it('接口失败时显示原因并可重试', async () => {
    getMembers.mockRejectedValueOnce(new Error('boom'))
    renderPage()

    expect(await screen.findByText('网络异常，请检查连接后重试')).toBeTruthy()
    getMembers.mockResolvedValueOnce({ items: members, page: 1, pageSize: 20, total: 1 })
    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('落影')).toBeTruthy()
  })

  it('总数超过一页时渲染分页', async () => {
    getMembers.mockResolvedValue({ items: members, page: 1, pageSize: 20, total: 45 })
    renderPage()
    expect(await screen.findByText('1 / 3')).toBeTruthy()
  })

  it('点成员组标签把 groupId 带进请求，再点「全部」清掉', async () => {
    getMemberGroups.mockResolvedValue([{ groupId: 'g-arch', name: '建筑师', memberCount: 3 }])
    renderPage()

    const chip = await screen.findByRole('button', { name: /^建筑师/ })
    fireEvent.click(chip)
    await waitFor(() =>
      expect(getMembers).toHaveBeenLastCalledWith(expect.objectContaining({ groupId: 'g-arch' })),
    )

    fireEvent.click(screen.getByRole('button', { name: '全部' }))
    await waitFor(() =>
      expect(getMembers).toHaveBeenLastCalledWith(expect.objectContaining({ groupId: undefined })),
    )
  })
})
