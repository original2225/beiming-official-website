/**
 * 用户投稿抽屉 —— 指南页右上角「写指南」。
 *
 * 走 `/guides/me/articles`：只建草稿、改自己的、提交审核。
 * 审核通过与否在管理员那侧，这里不给任何「直接发布」的入口。
 *
 * slug 不让用户填：后端要求合法 slug，手填很容易 400；这里用时间戳兜底，
 * 标题随时能改，slug 只是内部标识。
 */
import { useEffect, useRef, useState } from 'react'
import { SideDrawer } from '../common/SideDrawer'
import { MarkdownToolbar } from '../content/MarkdownToolbar'
import { GUIDE_TYPE_OPTIONS } from './guideTypes'
import { createMyGuide, submitMyGuide } from '../../api/modules/guideAdmin'
import { getGuideCategories } from '../../api/modules/public'

interface Props {
  onClose: () => void
  /** 保存或提交成功后回调，页面据此刷新列表 */
  onDone: (message: string) => void
}

export function GuideSubmitDrawer({ onClose, onDone }: Props) {
  const [title, setTitle] = useState('')
  const [summary, setSummary] = useState('')
  const [body, setBody] = useState('')
  const [type, setType] = useState('PLAY_GUIDE')
  const [categoryId, setCategoryId] = useState('')
  const [reason, setReason] = useState('投稿新指南')
  const [categories, setCategories] = useState<Array<{ categoryId: string; name: string }>>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bodyRef = useRef<HTMLTextAreaElement | null>(null)

  useEffect(() => {
    let alive = true
    // 指南自己的分类在 /guides/categories（cat-guide-*），不是 content 那套 cat_uuid；
    // 传错了后端会回 404/43901 category not found
    void getGuideCategories()
      .then((payload: unknown) => {
        if (!alive) return
        const items = (payload as { items?: Array<{ categoryId?: string; name?: string; archived?: boolean }> })?.items ?? []
        const list = items
          .filter((item) => !item.archived && item.categoryId && item.name)
          .map((item) => ({ categoryId: String(item.categoryId), name: String(item.name) }))
        setCategories(list)
        setCategoryId((current) => current || list[0]?.categoryId || '')
      })
      .catch(() => {
        if (alive) setCategories([])
      })
    return () => {
      alive = false
    }
  }, [])

  const validate = (): string | null => {
    if (title.trim().length < 2) return '标题至少 2 个字'
    if (body.trim().length < 10) return '正文太短了，至少写几句'
    if (!categoryId) return '先选一个章节分类'
    if (!reason.trim()) return '写一句投稿理由，审核的人要看'
    return null
  }

  const run = async (thenSubmit: boolean) => {
    const problem = validate()
    if (problem) {
      setError(problem)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const created = await createMyGuide({
        slug: `user-guide-${Date.now()}`,
        title: title.trim(),
        summary: summary.trim() || undefined,
        body,
        type,
        categoryId,
        reason: reason.trim(),
      })
      if (thenSubmit) {
        await submitMyGuide(created.guideId, reason.trim())
        onDone('已提交审核，管理员通过后会出现在指南列表里')
      } else {
        onDone('草稿已保存，可以在「我的投稿」里接着改')
      }
    } catch (err) {
      const message =
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '保存失败')
          : '保存失败'
      setError(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <SideDrawer
      title="写一篇指南"
      description="先存草稿也行；提交审核后由管理员决定是否上线。"
      onClose={onClose}
      widthClass="max-w-[760px]"
    >
      <div className="space-y-4">
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">标题</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13.5px]"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="这篇指南讲什么"
          />
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block">
            <span className="text-[11px] tracking-[0.14em] text-text-muted">类型</span>
            <select
              className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              {GUIDE_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] tracking-[0.14em] text-text-muted">章节</span>
            <select
              className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              {categories.length === 0 && <option value="">（读不到章节）</option>}
              {categories.map((item) => (
                <option key={item.categoryId} value={item.categoryId}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">摘要（可选）</span>
          <textarea
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px] leading-relaxed"
            rows={2}
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            placeholder="列表里显示的一两句话"
          />
        </label>

        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <span className="text-[11px] tracking-[0.14em] text-text-muted">正文</span>
            <span className="text-[11px] text-text-muted">{body.length} 字</span>
          </div>
          <MarkdownToolbar value={body} onChange={setBody} textareaRef={bodyRef} disabled={busy} />
          <textarea
            ref={bodyRef}
            className="min-h-[300px] w-full rounded-sm border border-rim bg-transparent px-3 py-2 font-mono text-[13px] leading-[1.7]"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            placeholder={'用上面的按钮插标题和列表，或者直接写 Markdown。\n\n## 先做什么\n\n1. 第一步\n2. 第二步'}
          />
        </div>

        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">投稿理由</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="为什么写这篇 / 补了什么"
          />
        </label>

        {error && <p className="text-[12.5px] text-oxblood">{error}</p>}

        <div className="flex gap-2 pt-1">
          <button
            type="button"
            className="btn-ink-ghost text-sm"
            disabled={busy}
            onClick={() => void run(false)}
          >
            存草稿
          </button>
          <button
            type="button"
            className="btn-ink text-sm"
            disabled={busy}
            onClick={() => void run(true)}
          >
            保存并提交审核
          </button>
        </div>
      </div>
    </SideDrawer>
  )
}
