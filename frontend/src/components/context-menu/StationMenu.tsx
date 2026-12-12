/**
 * 站内右键菜单
 *
 * 目的：社区内容区右键给出「返回上一级 / 复制选中 / 复制图片 / 复制链接」以及管理员的管理动作，
 * 而不是每次弹浏览器那套。
 *
 * 三条红线：
 * 1. 输入框、可编辑区一律放行原生菜单 —— 否则粘贴、拼写检查、输入法全废。
 * 2. 只在 `[data-ctx-scope]` 包裹的内容区生效，不动全站。
 * 3. 最后留一条「浏览器菜单」出口；浏览器保留区（视频、全屏）也不拦。
 */

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, ArrowRight, Copy, ImageOff, Link2, RotateCw, Quote } from 'lucide-react'

export type MenuItem =
  | { kind: 'item'; label: string; icon?: ReactNode; onSelect: () => void | Promise<void>; disabled?: boolean; danger?: boolean; hint?: string }
  | { kind: 'separator' }
  | { kind: 'group'; label: string }

export interface MenuRequest {
  x: number
  y: number
  items: MenuItem[]
  title?: string
}

/** 业务侧提供动作；返回 null 表示这一块不归它管。 */
export type MenuResolver = (event: MouseEvent) => MenuItem[] | null

interface ContextMenuApi {
  /** 页面注册一层动作，返回注销函数。后注册的先问。 */
  register: (resolver: MenuResolver) => () => void
  /** 手动在某个坐标打开菜单（给「⋯」按钮复用） */
  openAt: (request: MenuRequest) => void
  close: () => void
}

/**
 * 没挂 Provider 时的兜底：右键什么都不做。
 *
 * 以前这里 throw，结果凡是调用 `useStationMenu` 的页面在测试里、
 * 或者被单独渲染（无 Provider）时直接炸掉 —— 右键只是增强，
 * 缺了它页面照样该能看能点。
 */
const NOOP_MENU: ContextMenuApi = {
  register: () => () => {},
  openAt: () => {},
  close: () => {},
}

const ContextMenuCtx = createContext<ContextMenuApi>(NOOP_MENU)

export function useStationMenu(): ContextMenuApi {
  return useContext(ContextMenuCtx)
}

/** 输入类元素放行原生菜单。 */
const NATIVE_SELECTOR = 'input, textarea, select, [contenteditable="true"], [data-native-menu]'

function isNativeZone(target: HTMLElement): boolean {
  return Boolean(target.closest(NATIVE_SELECTOR))
}

async function copyText(text: string) {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  // 老浏览器的退路：一个看不见的 textarea + execCommand
  const el = document.createElement('textarea')
  el.value = text
  el.style.position = 'fixed'
  el.style.opacity = '0'
  document.body.appendChild(el)
  el.select()
  document.execCommand('copy')
  el.remove()
}

async function copyImage(src: string) {
  const response = await fetch(src, { credentials: 'include' })
  if (!response.ok) throw new Error(`图片取不回来（${response.status}）`)
  const blob = await response.blob()
  if (!blob.type.startsWith('image/')) throw new Error('这个地址不是图片')
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    throw new Error('当前浏览器不支持把图片写进剪贴板')
  }
  await navigator.clipboard.write([new ClipboardItem({ [blob.type]: blob })])
}

/**
 * 通用动作：任何位置都能拿到的那几条 + 选中文字 / 图片 / 链接的增量动作。
 * 业务 resolver 的动作会接在这后面。
 */
function buildDefaultItems(event: MouseEvent, notify: (text: string) => void): MenuItem[] {
  const target = event.target as HTMLElement
  const items: MenuItem[] = []

  const img = target.closest('img') as HTMLImageElement | null
  if (img?.src) {
    const src = img.currentSrc || img.src
    items.push({
      kind: 'item',
      label: '复制图片',
      icon: <Copy size={14} />,
      onSelect: async () => {
        try {
          await copyImage(src)
          notify('图片已复制')
        } catch (error) {
          notify(error instanceof Error ? error.message : '复制图片失败')
        }
      },
    })
    items.push({
      kind: 'item',
      label: '在新标签打开图片',
      icon: <Link2 size={14} />,
      onSelect: () => { window.open(src, '_blank', 'noopener') },
    })
    items.push({ kind: 'separator' })
  }

  const anchor = target.closest('a[href]') as HTMLAnchorElement | null
  if (anchor) {
    const href = anchor.href
    items.push({
      kind: 'item',
      label: '在新标签打开链接',
      icon: <Link2 size={14} />,
      onSelect: () => { window.open(href, '_blank', 'noopener') },
    })
    items.push({
      kind: 'item',
      label: '复制链接地址',
      icon: <Copy size={14} />,
      onSelect: async () => {
        await copyText(href)
        notify('链接已复制')
      },
    })
    items.push({ kind: 'separator' })
  }

  const selection = window.getSelection()?.toString().trim() ?? ''
  if (selection) {
    items.push({
      kind: 'item',
      label: '复制选中文字',
      icon: <Copy size={14} />,
      onSelect: async () => {
        await copyText(selection)
        notify('已复制')
      },
    })
    items.push({
      kind: 'item',
      label: '复制为引用',
      icon: <Quote size={14} />,
      hint: '带 > 前缀',
      onSelect: async () => {
        await copyText(
          selection
            .split('\n')
            .map((line) => `> ${line}`)
            .join('\n'),
        )
        notify('已复制为引用块')
      },
    })
    items.push({ kind: 'separator' })
  }

  items.push(
    {
      kind: 'item',
      label: '返回上一级',
      icon: <ArrowLeft size={14} />,
      disabled: window.history.length <= 1,
      onSelect: () => window.history.back(),
    },
    {
      kind: 'item',
      label: '前进',
      icon: <ArrowRight size={14} />,
      onSelect: () => window.history.forward(),
    },
    {
      kind: 'item',
      label: '刷新',
      icon: <RotateCw size={14} />,
      onSelect: () => window.location.reload(),
    },
    {
      kind: 'item',
      label: '复制本页链接',
      icon: <Link2 size={14} />,
      onSelect: async () => {
        await copyText(window.location.href)
        notify('本页链接已复制')
      },
    },
  )

  if (items.length === 0) {
    items.push({ kind: 'item', label: '这里没有可用的站内动作', icon: <ImageOff size={14} />, disabled: true, onSelect: () => {} })
  }
  return items
}

interface MenuState extends MenuRequest {
  focused: number
}

const ITEM_HEIGHT = 34

export function StationMenuProvider({ children }: { children: ReactNode }) {
  const resolvers = useRef<MenuResolver[]>([])
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [toast, setToast] = useState('')
  const boxRef = useRef<HTMLDivElement | null>(null)

  const notify = useCallback((text: string) => {
    setToast(text)
    window.setTimeout(() => setToast(''), 1800)
  }, [])

  const close = useCallback(() => setMenu(null), [])

  const openAt = useCallback((request: MenuRequest) => {
    const selectable = request.items.filter((item) => item.kind === 'item')
    setMenu({ ...request, focused: selectable.length ? 0 : -1 })
  }, [])

  const register = useCallback((resolver: MenuResolver) => {
    resolvers.current = [resolver, ...resolvers.current]
    return () => {
      resolvers.current = resolvers.current.filter((item) => item !== resolver)
    }
  }, [])

  useEffect(() => {
    const onContextMenu = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null
      if (!target) return
      // 输入框 / 可编辑区：放行原生，但要把已经开着的站内菜单收掉
      if (isNativeZone(target)) {
        close()
        return
      }
      // 只有标了 scope 的内容区才接管
      if (!target.closest('[data-ctx-scope]')) {
        close()
        return
      }
      // Shift + 右键：给浏览器原生菜单留后门
      if (event.shiftKey) {
        close()
        return
      }

      const extra: MenuItem[] = []
      for (const resolver of resolvers.current) {
        const produced = resolver(event)
        if (produced && produced.length) {
          extra.push({ kind: 'separator' }, ...produced)
          break
        }
      }

      event.preventDefault()
      openAt({
        x: event.clientX,
        y: event.clientY,
        items: [...buildDefaultItems(event, notify), ...extra],
      })
    }
    // capture：页面内部若有元素 stopPropagation，冒泡阶段就收不到了
document.addEventListener('contextmenu', onContextMenu, true)
    return () => document.removeEventListener('contextmenu', onContextMenu, true)
  }, [notify, openAt, close])

  // 点外部 / 滚轮 / 窗口变化都收起来
  useEffect(() => {
    if (!menu) return
    const onDown = (event: MouseEvent) => {
      if (!boxRef.current?.contains(event.target as Node)) close()
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close()
        return
      }
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Enter') return
      event.preventDefault()
      const selectable = menu.items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => item.kind === 'item' && !item.disabled)
      if (!selectable.length) return
      if (event.key === 'Enter') {
        const current = selectable.find(({ index }) => index === menu.focused) ?? selectable[0]
        if (current.item.kind === 'item') void current.item.onSelect()
        close()
        return
      }
      const step = event.key === 'ArrowDown' ? 1 : -1
      const position = selectable.findIndex(({ index }) => index === menu.focused)
      const next = selectable[(position + step + selectable.length) % selectable.length]
      setMenu({ ...menu, focused: next.index })
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', close)
    window.addEventListener('scroll', close, true)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [menu, close])

  // 贴边翻转
  const position = useMemo(() => {
    if (!menu) return { left: 0, top: 0 }
    const width = 232
    const height = menu.items.length * ITEM_HEIGHT + 28
    const left = Math.min(menu.x, window.innerWidth - width - 12)
    const top = Math.min(menu.y, window.innerHeight - height - 12)
    return { left: Math.max(8, left), top: Math.max(8, top) }
  }, [menu])

  const api = useMemo<ContextMenuApi>(() => ({ register, openAt, close }), [register, openAt, close])

  return (
    <ContextMenuCtx.Provider value={api}>
      {children}
      {menu &&
        createPortal(
          <div
            ref={boxRef}
            role="menu"
            style={{ position: 'fixed', left: position.left, top: position.top, width: 232, zIndex: 9999 }}
            className="bg-surface-elevated border border-rim shadow-lg py-1 text-sm select-none"
          >
            {menu.items.map((item, index) => {
              if (item.kind === 'separator') {
                return <div key={`sep-${index}`} className="my-1 border-t border-rim/50" />
              }
              if (item.kind === 'group') {
                return (
                  <p key={`group-${index}`} className="px-3 pt-2 pb-1 text-[0.7rem] text-text-muted tracking-wider">
                    {item.label}
                  </p>
                )
              }
              const active = menu.focused === index
              return (
                <button
                  key={`item-${index}-${item.label}`}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onMouseEnter={() => setMenu({ ...menu, focused: index })}
                  onClick={() => {
                    void item.onSelect()
                    close()
                  }}
                  className={[
                    'w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors',
                    item.disabled ? 'text-text-muted/50 cursor-not-allowed' : 'text-text-primary',
                    item.danger ? 'hover:bg-cinnabar/15 hover:text-cinnabar' : 'hover:bg-ink-700/50',
                    active && !item.disabled ? (item.danger ? 'bg-cinnabar/15 text-cinnabar' : 'bg-ink-700/50') : '',
                  ].join(' ')}
                >
                  <span className="shrink-0 opacity-70">{item.icon}</span>
                  <span className="flex-1 truncate">{item.label}</span>
                  {item.hint && <span className="text-[0.68rem] text-text-muted shrink-0">{item.hint}</span>}
                </button>
              )
            })}
            <div className="my-1 border-t border-rim/50" />
            <p className="px-3 py-1 text-[0.66rem] text-text-muted">Shift + 右键用浏览器菜单</p>
          </div>,
          document.body,
        )}
      {toast &&
        createPortal(
          <div
            style={{ position: 'fixed', left: '50%', bottom: 40, transform: 'translateX(-50%)', zIndex: 10000 }}
            className="px-4 py-2 bg-ink-800 text-text-primary text-xs border border-rim shadow-lg"
          >
            {toast}
          </div>,
          document.body,
        )}
    </ContextMenuCtx.Provider>
  )
}
