/**
 * 404 兜底页测试：
 *   - 任何打错的地址都不该白屏 —— 显示「此页不存在」和当前 path
 *   - 「回首页」「看公告」两个链接指向存在
 */
import { describe, it, expect } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Routes, Route } from 'react-router-dom'
import { NotFoundPage } from './NotFoundPage'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('NotFoundPage 404', () => {
  it('显示「此页不存在」并回显当前路径', () => {
    renderAt('/no-such-page')
    expect(screen.getByText('此页不存在')).toBeInTheDocument()
    expect(screen.getByText('/no-such-page')).toBeInTheDocument()
  })

  it('提供回首页与看公告两个入口', () => {
    renderAt('/x')
    expect(screen.getByRole('link', { name: '回首页' })).toHaveAttribute('href', '/')
    expect(screen.getByRole('link', { name: '看公告' })).toBeInTheDocument()
  })
})
