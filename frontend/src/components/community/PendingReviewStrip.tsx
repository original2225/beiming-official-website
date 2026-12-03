/**
 * 待审核提醒条 —— 贴在社区列表页顶部，只对能审核的人可见。
 *
 * 为什么要它：公开列表只显示已通过的帖子，待审的帖子在社区里根本看不见。
 * 没有这条，审核员还是得离开社区去后台找一个列表，能力做了也等于没做。
 *
 * 后端 `/community/admin/posts` 支持 `status` 过滤，但不支持按板块过滤，
 * 所以这里是全站待审队列，不假装能按当前板块筛。
 */

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldCheck } from 'lucide-react'
import { getAdminPosts } from '../../api/modules/admin'
import { ROUTES } from '../../constants/routes'
import { useCurrentUser } from '../../hooks/useCurrentUser'

interface PendingItem {
  postId: string
  title: string
  authorName: string
  createdAt?: string
}

/** 后台响应是 Map 拼装，字段靠 typeof 守卫读，别信手写的 interface。 */
function readItems(raw: unknown): PendingItem[] {
  const rows = (raw as { items?: unknown } | null)?.items
  if (!Array.isArray(rows)) return []
  const out: PendingItem[] = []
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue
    const item = row as Record<string, unknown>
    const postId = typeof item.postId === 'string' ? item.postId : ''
    if (!postId) continue
    const author = item.author
    const authorName =
      author && typeof author === 'object' && typeof (author as Record<string, unknown>).displayNameSnapshot === 'string'
        ? String((author as Record<string, unknown>).displayNameSnapshot)
        : '未知用户'
    out.push({
      postId,
      title: typeof item.title === 'string' ? item.title : '无标题',
      authorName,
      createdAt: typeof item.createdAt === 'string' ? item.createdAt : undefined,
    })
  }
  return out
}

export function PendingReviewStrip() {
  const user = useCurrentUser()
  const canReview = user?.role === 'ADMIN' || user?.role === 'OWNER' || user?.role === 'HELPER'
  const [items, setItems] = useState<PendingItem[]>([])
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!canReview) return
    let alive = true
    void getAdminPosts({ status: 'PENDING_REVIEW', pageSize: 20 })
      .then((raw) => {
        if (alive) setItems(readItems(raw))
      })
      .catch(() => {
        // 审核队列拉不到不该把整个列表页拖成错误页：静默不显示即可。
        if (alive) setItems([])
      })
    return () => {
      alive = false
    }
  }, [canReview])

  if (!canReview || items.length === 0) return null

  return (
    <div className="mb-4 border border-rim bg-surface-elevated p-3">
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left text-sm text-ochre"
        onClick={() => setOpen((value) => !value)}
      >
        <ShieldCheck size={15} />
        有 {items.length} 篇帖子等待审核
        <span className="ml-auto text-xs text-text-muted">{open ? '收起' : '展开'}</span>
      </button>
      {open && (
        <ul className="mt-2 flex flex-col divide-y divide-rim">
          {items.map((item) => (
            <li key={item.postId} className="py-2">
              <Link
                to={ROUTES.POST.replace(':postId', item.postId)}
                className="text-sm text-text-primary hover:text-indigo"
              >
                {item.title}
              </Link>
              <span className="ml-2 text-xs text-text-muted">— {item.authorName}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
