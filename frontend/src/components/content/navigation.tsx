/**
 * 内容详情页的两种导航：面包屑与上一篇 / 下一篇。
 *
 * 为什么单独抽出来：四个详情页各写一遍会出现四种「返回」样式，
 * 而这两块只依赖路由，不依赖任何业务字段，抽出来后各页只传文案。
 */
import { Link } from 'react-router-dom'
import { cn } from '../../utils/cn'

interface ContentBreadcrumbProps {
  /** 列表页名称，例如「公告」 */
  section: string
  /** 列表页路由 */
  to: string
  /** 当前条目，加载完成前可省略 */
  current?: string
}

export function ContentBreadcrumb({ section, to, current }: ContentBreadcrumbProps) {
  return (
    <nav aria-label="面包屑" className="mb-6 flex flex-wrap items-center gap-1.5 text-xs text-text-muted">
      <Link to="/" className="transition-colors hover:text-indigo">首页</Link>
      <span aria-hidden="true">/</span>
      <Link to={to} className="transition-colors hover:text-indigo">{section}</Link>
      <span aria-hidden="true">/</span>
      {/* 标题可能很长，截断在面包屑这一行里，不要让整块换行把正文推下去 */}
      <span className="max-w-[24rem] truncate text-text-secondary" aria-current="page">{current ?? '详情'}</span>
    </nav>
  )
}

export interface AdjacentLink {
  to: string
  title: string
}

interface AdjacentNavProps {
  previous?: AdjacentLink
  next?: AdjacentLink
}

/**
 * 上一篇 / 下一篇。
 *
 * 后端没有相邻条目接口，序号由调用方用列表接口算：列表默认按发布时间倒序，
 * 所以「上一篇」= 列表里更靠前（更新）的一条。找不到当前位置就两端都不渲染，
 * 而不是猜一条给用户点。
 */
export function AdjacentNav({ previous, next }: AdjacentNavProps) {
  if (!previous && !next) return null

  return (
    <nav aria-label="相邻内容" className="mt-12 grid gap-3 border-t border-rim pt-6 sm:grid-cols-2">
      {previous ? (
        <Link to={previous.to} className="group block rounded-lg border border-rim p-4 transition-colors hover:border-indigo">
          <span className="font-display text-xs tracking-widest text-text-muted">上一篇</span>
          <span className="mt-1 block text-sm text-text-secondary transition-colors group-hover:text-text-primary">{previous.title}</span>
        </Link>
      ) : (
        <span className="hidden sm:block" aria-hidden="true" />
      )}
      {next && (
        <Link
          to={next.to}
          className={cn(
            'group block rounded-lg border border-rim p-4 transition-colors hover:border-indigo',
            !previous && 'sm:col-start-2',
            'sm:text-right',
          )}
        >
          <span className="font-display text-xs tracking-widest text-text-muted">下一篇</span>
          <span className="mt-1 block text-sm text-text-secondary transition-colors group-hover:text-text-primary">{next.title}</span>
        </Link>
      )}
    </nav>
  )
}
