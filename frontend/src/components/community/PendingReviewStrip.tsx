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
    // 2026-12-09 花蝉：「帖子的这个白色有点违和了」。
    // 原来用 bg-surface-elevated，纸面主题下那是纯白 #FFFFFF，而页面底是
    // 宣纸 #E0D8C8 —— 冷暖反差一下就把这块推成「贴上去的白纸」，抢焦点。
    // 四色实测（纯白 / surface-light #F7F5F0 / panel-ink=页面底 / 页面底深一档）
    // 让视觉模型排序，结论是 #F7F5F0 最平衡：同属暖色系、比纸面亮一档、
    // 靠圆角+细边+投影仍能认成独立提示条；纯白最刺眼，panel-ink 直接等于
    // 页面底会「陷」进去。深色主题下 surface-light 是 #3D3D3D，同样比
    // surface (#2D2D2D) 亮一档，两套皮行为一致。
    // 2026-12-09：`shadow-paper` 这个 Tailwind 类不能直接用 —— 它在编译期就把
    // @theme 里深色主题的值（rgba(0,0,0,.2) 0 4px 20px）写进了 --tw-shadow，
    // 于是 `.paper-light` 里对 --shadow-paper 的覆盖（0 2px 12px rgba(60,48,30,.10)）
    // 追不到类上，纸面主题会顶着一层发脏的黑影。改走内联 var，跟着主题走。
    <div
      className="mb-4 rounded-lg border border-ochre/25 bg-ochre/[0.09] p-3"
      style={{ boxShadow: 'var(--shadow-paper)' }}
    >
      {/*
        2026-12-09 对比度修正：原来标题文字用 text-ochre，在条内那层 9% 赭底上
        只有 4.24:1（纸面）/ 4.37:1（深色），都差一点点没过 AA。
        试过把赭底调淡到 0.04 —— 纸面刚好 4.52，余量只有 0.02，主题一改就掉线，
        而且底色淡到那个程度，这个提示条基本就看不见了。

        所以反过来做：「这是待办」这个语义交给赭色边框和盾牌图标表达，文字本身
        回到正文色 —— 12.71:1（纸面）/ 11.39:1（深色），怎么改主题都不会掉。
        次要文字（展开/收起、作者名）同理：text-muted 在深色下只有 4.30，
        一起换成 text-secondary（6.47 / 5.94）。
      */}
      <button
        type="button"
        className="flex w-full items-center gap-2 text-left text-sm text-text-primary"
        onClick={() => setOpen((value) => !value)}
      >
        <ShieldCheck size={15} className="text-ochre" />
        有 {items.length} 篇帖子等待审核
        <span className="ml-auto text-xs text-text-secondary">{open ? '收起' : '展开'}</span>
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
              <span className="ml-2 text-xs text-text-secondary">— {item.authorName}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
