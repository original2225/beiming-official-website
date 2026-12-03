/**
 * 素材管理页 —— 锁住审核契约与两档权限。
 * 审核：reason（审计）+ reviewOpinion（作者可见）都必填；request-changes 还要 publicComment。
 * 权限：审核 HELPER 起，精选/下线/归档只 ADMIN/OWNER。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const h = vi.hoisted(() => ({
  listAdminMaterials: vi.fn(),
  reviewMaterial: vi.fn(),
  setMaterialFeatured: vi.fn(),
  offlineMaterial: vi.fn(),
  archiveMaterial: vi.fn(),
  role: { value: 'ADMIN' as string },
}))

vi.mock('../../api/modules/materialAdmin', () => ({
  listAdminMaterials: h.listAdminMaterials,
  reviewMaterial: h.reviewMaterial,
  setMaterialFeatured: h.setMaterialFeatured,
  offlineMaterial: h.offlineMaterial,
  archiveMaterial: h.archiveMaterial,
}))
vi.mock('../../hooks/usePermissions', () => ({
  usePermissions: () => {
    const rank: Record<string, number> = { USER: 0, HELPER: 1, ADMIN: 2, OWNER: 3 }
    return {
      user: { role: h.role.value },
      hasRole: (required: string) => rank[h.role.value] >= (rank[required] ?? 99),
      hasCapability: () => false,
      canAccessAdmin: rank[h.role.value] >= 1,
      canAccessOps: false,
    }
  },
}))

import { AdminMaterialsPage } from './AdminMaterialsPage'

const pending = {
  materialId: 'mat-1',
  slug: 'mat-1',
  title: '主城夜景截图',
  summary: '去年跨年活动拍的。',
  status: 'PENDING_REVIEW',
  category: { categoryId: 'cat-1', name: '建筑截图' },
  updatedAt: '2026-12-03T20:00:00+08:00',
}

const approved = { ...pending, materialId: 'mat-2', title: '红石机器记录', status: 'APPROVED' }

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminMaterialsPage />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  h.listAdminMaterials.mockReset()
  h.reviewMaterial.mockReset()
  h.setMaterialFeatured.mockReset()
  h.offlineMaterial.mockReset()
  h.archiveMaterial.mockReset()
  h.role.value = 'ADMIN'
  h.listAdminMaterials.mockResolvedValue({ items: [pending], page: 1, pageSize: 20, total: 1 })
  h.reviewMaterial.mockResolvedValue({ ...pending, status: 'APPROVED' })
  h.setMaterialFeatured.mockResolvedValue({ ...approved, status: 'FEATURED' })
})

describe('素材管理', () => {
  it('默认拉待审核队列，并显示分类与状态', async () => {
    renderPage()
    expect(await screen.findByText('主城夜景截图')).toBeTruthy()
    expect(h.listAdminMaterials).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'PENDING_REVIEW', page: 1, pageSize: 20 }),
    )
    expect(screen.getByText('建筑截图')).toBeTruthy()
  })

  it('审核意见没填时本地拦下，不打接口', async () => {
    renderPage()
    await screen.findByText('主城夜景截图')
    fireEvent.click(screen.getByRole('button', { name: /主城夜景截图/ }))

    fireEvent.change(screen.getByPlaceholderText('例如：内容符合素材规范'), {
      target: { value: '内容合规' },
    })
    fireEvent.click(screen.getByRole('button', { name: '通过' }))

    expect(await screen.findByText('审核意见必填，作者能看到这段话。')).toBeTruthy()
    expect(h.reviewMaterial).not.toHaveBeenCalled()
  })

  it('填齐后按后端字段提交通过审核', async () => {
    renderPage()
    await screen.findByText('主城夜景截图')
    fireEvent.click(screen.getByRole('button', { name: /主城夜景截图/ }))

    fireEvent.change(screen.getByPlaceholderText('例如：内容符合素材规范'), {
      target: { value: '内容合规' },
    })
    const textareas = screen.getAllByRole('textbox')
    // 审核意见是第二个 textarea（第一个是处理说明 input 之外的 textarea 集合）
    fireEvent.change(textareas[1], { target: { value: '拍得很好，已通过' } })

    fireEvent.click(screen.getByRole('button', { name: '通过' }))

    await waitFor(() => expect(h.reviewMaterial).toHaveBeenCalledTimes(1))
    expect(h.reviewMaterial).toHaveBeenCalledWith('mat-1', 'approve', {
      reason: '内容合规',
      reviewOpinion: '拍得很好，已通过',
      publicComment: undefined,
    })
  })

  it('要求修改必须写退回说明', async () => {
    renderPage()
    await screen.findByText('主城夜景截图')
    fireEvent.click(screen.getByRole('button', { name: /主城夜景截图/ }))

    fireEvent.change(screen.getByPlaceholderText('例如：内容符合素材规范'), {
      target: { value: '需要补充信息' },
    })
    const textareas = screen.getAllByRole('textbox')
    fireEvent.change(textareas[1], { target: { value: '缺拍摄时间' } })
    fireEvent.click(screen.getByRole('button', { name: '要求修改' }))

    expect(await screen.findByText('「要求修改」要写清具体改什么，作者按这段来改。')).toBeTruthy()
    expect(h.reviewMaterial).not.toHaveBeenCalled()
  })

  it('HELPER 能审核但看不到精选按钮', async () => {
    h.role.value = 'HELPER'
    h.listAdminMaterials.mockResolvedValue({ items: [approved], page: 1, pageSize: 20, total: 1 })

    renderPage()
    await screen.findByText('红石机器记录')
    fireEvent.click(screen.getByRole('button', { name: /红石机器记录/ }))

    expect(screen.queryByRole('button', { name: '精选到首页' })).toBeNull()
    expect(screen.queryByText('当前账号只能查看，审核需要协助者及以上权限。')).toBeNull()
  })

  it('ADMIN 对已通过的素材可以精选', async () => {
    h.listAdminMaterials.mockResolvedValue({ items: [approved], page: 1, pageSize: 20, total: 1 })

    renderPage()
    await screen.findByText('红石机器记录')
    fireEvent.click(screen.getByRole('button', { name: /红石机器记录/ }))
    fireEvent.change(screen.getByPlaceholderText('例如：内容符合素材规范'), {
      target: { value: '适合放首页' },
    })
    fireEvent.click(screen.getByRole('button', { name: '精选到首页' }))

    await waitFor(() => expect(h.setMaterialFeatured).toHaveBeenCalledWith('mat-2', true, '适合放首页'))
  })

  it('队列为空时给空态，接口失败时报错而不是空态', async () => {
    h.listAdminMaterials.mockResolvedValue({ items: [], page: 1, pageSize: 20, total: 0 })
    const view = renderPage()
    expect(await screen.findByText('这个状态下没有素材')).toBeTruthy()
    view.unmount()

    h.listAdminMaterials.mockRejectedValue(new Error('boom'))
    renderPage()
    expect(await screen.findByText('请求失败，请稍后重试。')).toBeTruthy()
    expect(screen.queryByText('这个状态下没有素材')).toBeNull()
  })
})
