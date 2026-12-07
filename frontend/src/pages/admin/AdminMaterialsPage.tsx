/**
 * 素材管理 —— 审核、精选、下线、归档。
 *
 * 权限分两档，和后端 `requireAny` 对齐：
 * 审核（通过/驳回/要求修改）HELPER 起；精选、下线、归档只 ADMIN/OWNER。
 *
 * 三个文案框各管一件事，别合并：
 * `reason` 只进审计；`reviewOpinion` 作者能看到（1~1000 字，必填）；
 * `publicComment` 只在「要求修改」时必填，是给作者的具体修改要求。
 */
import { useCallback, useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { usePermissions } from '../../hooks/usePermissions'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'
import {
  archiveMaterial,
  listAdminMaterials,
  offlineMaterial,
  reviewMaterial,
  setMaterialFeatured,
  type AdminMaterial,
  type MaterialReviewAction,
} from '../../api/modules/materialAdmin'

const STATUS_LABELS: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_REVIEW: '待审核',
  APPROVED: '已通过',
  FEATURED: '精选中',
  REJECTED: '已驳回',
  NEEDS_CHANGES: '待修改',
  OFFLINE: '已下线',
  ARCHIVED: '已归档',
  DELETED: '已删除',
}

const STATUS_FILTERS: Array<{ value: string; label: string }> = [
  { value: 'PENDING_REVIEW', label: '待审核' },
  { value: 'NEEDS_CHANGES', label: '待修改' },
  { value: 'APPROVED', label: '已通过' },
  { value: 'FEATURED', label: '精选中' },
  { value: 'OFFLINE', label: '已下线' },
  { value: '', label: '全部' },
]

const PAGE_SIZE = 20

function describeError(error: unknown): string {
  if (error instanceof ApiError) return describeApiError(error.code, error.message)
  return '请求失败，请稍后重试。'
}

export function AdminMaterialsPage() {
  const { hasRole } = usePermissions()
  const canReview = hasRole('HELPER')
  const canManage = hasRole('ADMIN')

  const [status, setStatus] = useState('PENDING_REVIEW')
  const [page, setPage] = useState(1)
  const [items, setItems] = useState<AdminMaterial[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const [selected, setSelected] = useState<AdminMaterial | null>(null)
  const [reason, setReason] = useState('')
  const [opinion, setOpinion] = useState('')
  const [publicComment, setPublicComment] = useState('')
  const [busy, setBusy] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const data = await listAdminMaterials({
        page,
        pageSize: PAGE_SIZE,
        status: status || undefined,
        sort: 'updatedAt_desc',
      })
      setItems(data.items ?? [])
      setTotal(data.total ?? 0)
    } catch (err) {
      setError(describeError(err))
    } finally {
      setLoading(false)
    }
  }, [page, status])

  useEffect(() => {
    void load()
  }, [load])

  const pick = (item: AdminMaterial) => {
    setSelected(item)
    setReason('')
    setOpinion('')
    setPublicComment('')
    setFormError(null)
    setNotice(null)
  }

  const finish = (updated: AdminMaterial, message: string) => {
    setSelected(updated)
    setNotice(message)
    setReason('')
    setOpinion('')
    setPublicComment('')
    void load()
  }

  const runReview = async (action: MaterialReviewAction, label: string) => {
    if (!selected) return
    if (!reason.trim()) {
      setFormError('处理说明必填，会写进审计记录。')
      return
    }
    if (!opinion.trim()) {
      setFormError('审核意见必填，作者能看到这段话。')
      return
    }
    if (action === 'request-changes' && !publicComment.trim()) {
      setFormError('「要求修改」要写清具体改什么，作者按这段来改。')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      const updated = await reviewMaterial(selected.materialId, action, {
        reason: reason.trim(),
        reviewOpinion: opinion.trim(),
        publicComment: action === 'request-changes' ? publicComment.trim() : undefined,
      })
      finish(updated, `已${label}。当前状态：${STATUS_LABELS[updated.status] ?? updated.status}`)
    } catch (err) {
      setFormError(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  const runManage = async (
    action: 'feature' | 'unfeature' | 'offline' | 'archive',
    label: string,
  ) => {
    if (!selected) return
    if (!reason.trim()) {
      setFormError('处理说明必填，会写进审计记录。')
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      const updated =
        action === 'feature'
          ? await setMaterialFeatured(selected.materialId, true, reason.trim())
          : action === 'unfeature'
            ? await setMaterialFeatured(selected.materialId, false, reason.trim())
            : action === 'offline'
              ? await offlineMaterial(selected.materialId, reason.trim())
              : await archiveMaterial(selected.materialId, reason.trim())
      finish(updated, `已${label}。当前状态：${STATUS_LABELS[updated.status] ?? updated.status}`)
    } catch (err) {
      // 43713：素材授权里没允许上首页，属于素材自身设置，不是操作者的问题
      setFormError(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <PageLayout variant="admin">
      <h1 className="mb-2 flex items-center gap-2 font-display text-2xl text-indigo">
        <Seal text="材" />
        素材管理
      </h1>
      <p className="mb-4 text-sm text-text-muted">
        审核玩家提交的素材：先通过，才能精选到首页。审核意见作者可见，处理说明只进审计。
      </p>
      <InkStroke className="mb-4" />

      <div className="panel-ink mb-4 flex flex-wrap items-center gap-2 p-3">
        {STATUS_FILTERS.map((item) => (
          <button
            key={item.value || 'all'}
            className={`border px-3 py-1.5 text-xs ${
              status === item.value
                ? 'border-ochre bg-ochre/10 text-ochre'
                : 'border-rim text-text-muted hover:border-ochre'
            }`}
            onClick={() => {
              setStatus(item.value)
              setPage(1)
            }}
          >
            {item.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-text-muted">共 {total} 条</span>
      </div>

      {error && <p className="mb-3 text-sm text-oxblood">{error}</p>}
      {loading && <LoadingState />}
      {!loading && !error && items.length === 0 && (
        <EmptyState
          title={status ? '这个状态下没有素材' : '还没有素材'}
          text={status ? '换个状态看看，或先去「待审核」处理新提交。' : '玩家提交素材后会出现在这里。'}
        />
      )}

      <div className="grid gap-4 lg:grid-cols-[22rem_1fr]">
        <div className="panel-ink max-h-[36rem] overflow-auto">
          {items.map((item) => (
            <button
              key={item.materialId}
              className={`block w-full border-b border-rim px-3 py-2 text-left hover:bg-surface ${
                selected?.materialId === item.materialId ? 'bg-surface' : ''
              }`}
              onClick={() => pick(item)}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-sm text-text-primary">{item.title}</span>
                <span className="shrink-0 text-xs text-text-muted">
                  {STATUS_LABELS[item.status] ?? item.status}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2 text-xs text-text-muted">
                <span className="truncate">{item.category?.name ?? '未分类'}</span>
                <span>·</span>
                <span>
                  <TimeDisplay iso={item.updatedAt ?? ''} />
                </span>
              </div>
            </button>
          ))}
        </div>

        <div className="panel-ink p-4">
          {!selected && <p className="text-sm text-text-muted">左侧选一条素材开始处理。</p>}

          {selected && (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm text-text-primary">{selected.title}</span>
                <span className="border border-rim px-2 py-0.5 text-xs text-ochre">
                  {STATUS_LABELS[selected.status] ?? selected.status}
                </span>
              </div>

              {selected.summary && (
                <p className="text-sm leading-relaxed text-text-secondary">{selected.summary}</p>
              )}

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">处理说明（只进审计，作者看不到）</span>
                <input
                  className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                  placeholder="例如：内容符合素材规范"
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="text-xs text-text-muted">审核意见（作者可见，必填）</span>
                <textarea
                  className="min-h-[4rem] border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                  value={opinion}
                  onChange={(event) => setOpinion(event.target.value)}
                />
              </label>

              {selected.status === 'PENDING_REVIEW' && (
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-text-muted">退回说明（「要求修改」必填，写清改哪里）</span>
                  <textarea
                    className="min-h-[4rem] border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-light/70"
                    value={publicComment}
                    onChange={(event) => setPublicComment(event.target.value)}
                  />
                </label>
              )}

              {formError && <p className="text-sm text-oxblood">{formError}</p>}
              {notice && <p className="text-sm text-jade">{notice}</p>}

              <div className="flex flex-wrap gap-2">
                {canReview && selected.status === 'PENDING_REVIEW' && (
                  <>
                    <button
                      className="border border-ochre bg-ochre/10 px-4 py-2 text-sm text-ochre hover:bg-ochre/20 disabled:opacity-50"
                      disabled={busy}
                      onClick={() => void runReview('approve', '通过审核')}
                    >
                      通过
                    </button>
                    <button
                      className="border border-rim px-4 py-2 text-sm text-jade hover:border-jade disabled:opacity-50"
                      disabled={busy}
                      onClick={() => void runReview('request-changes', '要求修改')}
                    >
                      要求修改
                    </button>
                    <button
                      className="border border-rim px-4 py-2 text-sm text-oxblood hover:border-oxblood disabled:opacity-50"
                      disabled={busy}
                      onClick={() => void runReview('reject', '驳回')}
                    >
                      驳回
                    </button>
                  </>
                )}

                {canManage && selected.status === 'APPROVED' && (
                  <button
                    className="border border-rim px-4 py-2 text-sm text-ochre hover:border-ochre disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void runManage('feature', '精选到首页')}
                  >
                    精选到首页
                  </button>
                )}
                {canManage && selected.status === 'FEATURED' && (
                  <button
                    className="border border-rim px-4 py-2 text-sm text-text-secondary hover:border-ochre disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void runManage('unfeature', '取消精选')}
                  >
                    取消精选
                  </button>
                )}
                {canManage && (selected.status === 'APPROVED' || selected.status === 'FEATURED') && (
                  <button
                    className="border border-rim px-4 py-2 text-sm text-text-secondary hover:border-oxblood disabled:opacity-50"
                    disabled={busy}
                    onClick={() => void runManage('offline', '下线')}
                  >
                    下线
                  </button>
                )}
                {canManage &&
                  ['DRAFT', 'REJECTED', 'NEEDS_CHANGES', 'OFFLINE'].includes(selected.status) && (
                    <button
                      className="border border-rim px-4 py-2 text-sm text-text-muted hover:border-oxblood disabled:opacity-50"
                      disabled={busy}
                      onClick={() => void runManage('archive', '归档')}
                    >
                      归档
                    </button>
                  )}
              </div>

              {!canReview && (
                <p className="text-xs text-text-muted">当前账号只能查看，审核需要协助者及以上权限。</p>
              )}
            </div>
          )}
        </div>
      </div>

      {totalPages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-3">
          <button
            className="border border-rim px-3 py-1 text-xs text-text-secondary disabled:opacity-40"
            disabled={page <= 1}
            onClick={() => setPage((value) => Math.max(1, value - 1))}
          >
            上一页
          </button>
          <span className="text-xs text-text-muted">
            {page} / {totalPages}
          </span>
          <button
            className="border border-rim px-3 py-1 text-xs text-text-secondary disabled:opacity-40"
            disabled={page >= totalPages}
            onClick={() => setPage((value) => value + 1)}
          >
            下一页
          </button>
        </div>
      )}
    </PageLayout>
  )
}
