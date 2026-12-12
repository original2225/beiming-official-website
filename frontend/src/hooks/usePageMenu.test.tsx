import { describe, expect, it, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { StationMenuProvider } from '../components/context-menu/StationMenu'
import { usePageMenu } from './usePageMenu'

function Harness({ items }: { items: Parameters<typeof usePageMenu>[0] }) {
  usePageMenu(items)
  return (
    <div data-ctx-scope>
      <p>空白区域</p>
      <div data-ctx-item>某个条目</div>
    </div>
  )
}

function renderWithMenu(items: Parameters<typeof usePageMenu>[0]) {
  return render(
    <StationMenuProvider>
      <Harness items={items} />
    </StationMenuProvider>,
  )
}

describe('usePageMenu', () => {
  it('右键空白处弹出页面动作', async () => {
    const onSelect = vi.fn()
    renderWithMenu([{ kind: 'item', label: '新建指南', onSelect }])

    fireEvent.contextMenu(screen.getByText('空白区域'))
    const entry = await screen.findByText('新建指南')
    fireEvent.click(entry)
    expect(onSelect).toHaveBeenCalledTimes(1)
  })

  it('右键带 data-ctx-item 的条目时不出页面级菜单', async () => {
    renderWithMenu([{ kind: 'item', label: '新建指南', onSelect: () => {} }])

    fireEvent.contextMenu(screen.getByText('某个条目'))
    // 等一拍，菜单不该出现
    await new Promise((resolve) => setTimeout(resolve, 30))
    expect(screen.queryByText('新建指南')).toBeNull()
  })

  it('items 为空时不贡献任何条目（菜单只剩组件自己的兜底项）', async () => {
    renderWithMenu([])

    fireEvent.contextMenu(screen.getByText('空白区域'))
    await new Promise((resolve) => setTimeout(resolve, 30))
    // 菜单壳是 StationMenu 的，它总要给一条「浏览器菜单」出口；
    // 这里只钉「页面级一个动作都没加」
    expect(screen.queryByText('新建指南')).toBeNull()
  })
})
