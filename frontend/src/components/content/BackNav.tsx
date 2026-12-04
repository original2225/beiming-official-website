/**
 * 详情页左上角的「返回上一级」胶囊。
 *
 * 为什么不再用面包屑：面包屑是一行 12px 小字，跟着正文一起滚走，
 * 读到文章三分之二想回列表得先滚回顶部（花蝉 2026-12-04 18:37 提的）。
 * 这里做成 sticky 胶囊，任何滚动位置都停在左上角。
 *
 * 结构上只用 `div` 不用 `nav`：`.paper-light nav.bm-nav` 那条规则会把
 * sticky 和 z-index 一起改掉，`nav` 标签在这个项目里已经被顶栏占住了。
 *
 * 定位依赖 AppShell 的 `<main class="p-4">`：负 margin 抵掉那 16px，
 * 让渐隐条横贯到内容区边缘，而不是浮在中间留一圈白边。
 */
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

interface BackNavProps {
  /** 上一级的路径 */
  to: string
  /** 上一级的名字，例如「指南」「社区」 */
  label: string
}

export function BackNav({ to, label }: BackNavProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const [stuck, setStuck] = useState(false)

  // 贴住之后再加深底色：刚进页面时它只是标题上方的一颗纽扣，
  // 滚起来才需要一层薄纱把正文挡在下面，否则两条文字会叠在一起。
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    // main 在后台版是滚动容器、在公开版是普通容器（滚动落在 window 上），两种都要认。
    const box = host.closest('main')
    const scrollBox = box && box.scrollHeight > box.clientHeight + 8 ? box : null
    const onScroll = () => {
      const y = scrollBox ? scrollBox.scrollTop : window.scrollY || document.documentElement.scrollTop
      setStuck(y > 6)
    }
    const target: HTMLElement | Window = scrollBox ?? window
    target.addEventListener('scroll', onScroll, { passive: true })
    onScroll()
    return () => target.removeEventListener('scroll', onScroll)
  }, [])

  return (
    <div ref={hostRef} className="back-nav" data-stuck={stuck ? 'true' : 'false'}>
      <Link to={to} className="back-pill" aria-label={`返回${label}`}>
        <svg
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="m15 18-6-6 6-6" />
        </svg>
        <span>{label}</span>
      </Link>
    </div>
  )
}
