/**
 * 新建章节（指南分类）。
 *
 * 后端只放 ADMIN/OWNER，slug 必须是 `[a-z0-9-]` 且惯例带 `guide-` 前缀。
 * 中文标题转不了拼音，slug 让管理员自己填，前缀自动补上——手写 `guide-` 容易漏。
 */
import { useState } from 'react'
import { SideDrawer } from '../common/SideDrawer'
import { createGuideCategory } from '../../api/modules/guideAdmin'

interface Props {
  onClose: () => void
  onDone: (message: string) => void
}

export function GuideCategoryDrawer({ onClose, onDone }: Props) {
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [description, setDescription] = useState('')
  const [sortOrder, setSortOrder] = useState('10')
  const [reason, setReason] = useState('新建指南章节')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (name.trim().length < 2) {
      setError('章节名至少 2 个字')
      return
    }
    const rawSlug = slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, '')
    if (!rawSlug) {
      setError('slug 只能用字母、数字和连字符')
      return
    }
    if (!reason.trim()) {
      setError('写一句理由，这步会进审计')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const fullSlug = rawSlug.startsWith('guide-') ? rawSlug : `guide-${rawSlug}`
      await createGuideCategory({
        name: name.trim(),
        slug: fullSlug,
        description: description.trim() || undefined,
        sortOrder: Number(sortOrder) || undefined,
        reason: reason.trim(),
      })
      onDone(`章节「${name.trim()}」已建好`)
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String((err as { message?: unknown }).message ?? '建章节失败')
          : '建章节失败',
      )
    } finally {
      setBusy(false)
    }
  }

  return (
    <SideDrawer title="新建章节" description="章节就是指南左栏里的一级分组。" onClose={onClose} widthClass="max-w-[520px]">
      <div className="space-y-3.5">
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">章节名</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13.5px]"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="比如：5-进阶玩法"
          />
        </label>
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">slug（字母数字连字符，自动补 guide- 前缀）</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 font-mono text-[13px]"
            value={slug}
            onChange={(event) => setSlug(event.target.value)}
            placeholder="advanced"
          />
        </label>
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">描述（可选）</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">排序（越小越靠前）</span>
          <input
            className="mt-1 w-24 rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
            value={sortOrder}
            onChange={(event) => setSortOrder(event.target.value)}
            inputMode="numeric"
          />
        </label>
        <label className="block">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">理由</span>
          <input
            className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </label>
        {error && <p className="text-[12.5px] text-oxblood">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="button" className="btn-ink-ghost text-sm" disabled={busy} onClick={onClose}>
            取消
          </button>
          <button type="button" className="btn-ink text-sm" disabled={busy} onClick={() => void submit()}>
            建章节
          </button>
        </div>
      </div>
    </SideDrawer>
  )
}
