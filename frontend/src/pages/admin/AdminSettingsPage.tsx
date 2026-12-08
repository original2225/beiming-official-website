/**
 * 后台设置（2026-12-02）。
 *
 * `GET/PATCH /admin/settings` 早就有，前端一直没有编辑入口 —— 后台的刷新间隔、导航显隐、
 * 仪表盘卡片这些只能靠改库。这页把它们放出来。
 *
 * 三条硬规矩（都是后端裁决，前端只负责把话说清楚）：
 * 1. `reason` 与 `idempotencyKey` 必填，缺一个就是 400/40001。
 * 2. 高影响改动（`hiddenModules` 里出现 `AUTH` / `ADMIN`，或改到 `highImpact` 的设置项）
 *    只有 OWNER 能提交，ADMIN 会拿 403/42001。
 * 3. `cannot hide all implemented modules` → 409/43710，前端不能替后端拦，但要把原话显示出来。
 */

import { useEffect, useMemo, useState } from 'react'
import { Settings2, Save } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { SETTING_DESC_LABELS, MODULE_KEY_LABELS } from '../../constants/adminLabels'
import { useRequest } from '../../hooks/useRequest'
import { getAdminSettings, updateAdminSettings } from '../../api/modules/admin'
import type { AdminLayoutView, AdminSettingsPatch, AdminSettingsView } from '../../types/view-models'

const DASHBOARD_CARD_LABELS: Record<string, string> = {
  todos: '待办',
  metrics: '指标',
  health: '健康',
  system: '系统',
  activity: '活动',
  modules: '模块状态',
}

/** 高影响模块：勾掉它们需要 OWNER。 */
const HIGH_IMPACT_MODULES = new Set(['AUTH', 'ADMIN'])

function newIdempotencyKey(): string {
  // 后端要求 8~80 字符；randomUUID 是 36 字符，正好。
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' || typeof b === 'number') return Number(a) === Number(b)
  return JSON.stringify(a) === JSON.stringify(b)
}

export function AdminSettingsPage() {
  const { data, loading, error, run } = useRequest<AdminSettingsView>()

  const [drafts, setDrafts] = useState<Record<string, unknown>>({})
  const [hidden, setHidden] = useState<string[]>([])
  const [cards, setCards] = useState<string[]>([])
  const [reason, setReason] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    run(() => getAdminSettings())
  }, [run])

  // 每次拉到新数据就把草稿同步成服务端的当前值，避免「保存后草稿还是旧的」。
  useEffect(() => {
    if (!data) return
    const next: Record<string, unknown> = {}
    for (const item of data.items ?? []) {
      next[item.key] = item.value
    }
    setDrafts(next)
    setHidden(data.layout?.hiddenModules ?? [])
    setCards(data.layout?.dashboardCards ?? [])
  }, [data])

  const items = data?.items ?? []
  const layout: AdminLayoutView = data?.layout ?? {}
  const moduleOrder = layout.navigationModuleOrder ?? []

  const changedItems = useMemo(
    () => items.filter((item) => !sameValue(drafts[item.key], item.value)),
    [items, drafts],
  )
  const hiddenChanged = JSON.stringify(hidden) !== JSON.stringify(layout.hiddenModules ?? [])
  const cardsChanged = JSON.stringify(cards) !== JSON.stringify(layout.dashboardCards ?? [])
  const changeCount = changedItems.length + (hiddenChanged ? 1 : 0) + (cardsChanged ? 1 : 0)

  /** 这次提交会不会撞上「需要 OWNER」的闸门 —— 提前提示，但拦不拦由后端说了算。 */
  const needsOwner =
    (hiddenChanged && hidden.some((key) => HIGH_IMPACT_MODULES.has(key))) ||
    changedItems.some((item) => item.highImpact)

  const toggle = (list: string[], value: string): string[] =>
    list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value]

  const save = async () => {
    setNotice(null)
    if (changeCount === 0) {
      setNotice({ ok: false, text: '没有改动需要保存。' })
      return
    }
    if (!reason.trim()) {
      setNotice({ ok: false, text: '请填写变更理由（后端必填，最多 200 字）。' })
      return
    }

    const body: AdminSettingsPatch = {
      reason: reason.trim(),
      idempotencyKey: newIdempotencyKey(),
    }
    if (changedItems.length > 0) {
      body.items = changedItems.map((item) => ({ key: item.key, value: drafts[item.key] }))
    }
    const layoutPatch: Partial<AdminLayoutView> = {}
    if (hiddenChanged) layoutPatch.hiddenModules = hidden
    if (cardsChanged) layoutPatch.dashboardCards = cards
    if (Object.keys(layoutPatch).length > 0) body.layout = layoutPatch

    setSaving(true)
    try {
      await updateAdminSettings(body)
      setNotice({ ok: true, text: '已保存。' })
      setReason('')
      run(() => getAdminSettings())
    } catch (raw) {
      const apiError = raw as { code?: number; message?: string }
      let text = apiError.message ?? '保存失败'
      if (apiError.code === 42001) {
        text = '这次改动涉及高影响项（隐藏 AUTH / ADMIN，或修改高影响设置），只有 OWNER 能提交。'
      } else if (apiError.code === 43710) {
        text = '不能把已实现的模块全部隐藏。'
      } else if (apiError.code === 43712) {
        text = '幂等键冲突（同一把钥匙配了不同内容），请重试。'
      } else if (apiError.code === 40001) {
        text = `参数不合规：${apiError.message ?? ''}`
      }
      setNotice({ ok: false, text })
    } finally {
      setSaving(false)
    }
  }

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="设" />
          <h1 className="font-display text-2xl text-indigo">后台设置</h1>
        </div>
        <InkStroke />
      </div>

      {loading && <LoadingState />}
      {error && <div className="panel-ink p-4 text-sm text-red-400">{error.message}</div>}

      {data && (
        <div className="space-y-4">
          <section className="panel-ink p-4">
            <h2 className="mb-3 font-display text-sm text-ochre">设置项</h2>
            {items.length === 0 ? (
              <p className="text-xs text-text-muted">没有可编辑的设置项。</p>
            ) : (
              <div className="space-y-3">
                {items.map((item) => {
                  const dirty = !sameValue(drafts[item.key], item.value)
                  return (
                    <div
                      key={item.key}
                      className={`flex flex-wrap items-center gap-3 border-b border-ink/5 pb-3 last:border-0 last:pb-0 ${
                        dirty ? 'text-ochre' : ''
                      }`}
                    >
                      <div className="min-w-[220px] flex-1">
                        <p className="font-mono text-xs text-text-primary">{item.key}</p>
                        <p className="mt-0.5 text-caption text-text-muted">
                          <span title={item.description ?? undefined}>
                            {SETTING_DESC_LABELS[item.key] ?? item.description ?? '—'}
                          </span>
                          {item.highImpact ? ' · 高影响（需 OWNER）' : ''}
                          {item.updatedBy ? ` · 最后由 ${item.updatedBy === 'system' ? '系统' : item.updatedBy}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {item.valueType === 'BOOLEAN' ? (
                          <label className="flex items-center gap-1.5 text-xs">
                            <input
                              type="checkbox"
                              checked={Boolean(drafts[item.key])}
                              onChange={(event) =>
                                setDrafts((prev) => ({ ...prev, [item.key]: event.target.checked }))
                              }
                              aria-label={item.key}
                            />
                            启用
                          </label>
                        ) : item.valueType === 'INTEGER' ? (
                          <input
                            type="number"
                            value={String(drafts[item.key] ?? '')}
                            onChange={(event) =>
                              setDrafts((prev) => ({ ...prev, [item.key]: Number(event.target.value) }))
                            }
                            aria-label={item.key}
                            className="w-28 rounded-md border border-ink/15 bg-surface px-2 py-1 text-sm text-text-primary"
                          />
                        ) : (
                          <input
                            type="text"
                            value={String(drafts[item.key] ?? '')}
                            onChange={(event) =>
                              setDrafts((prev) => ({ ...prev, [item.key]: event.target.value }))
                            }
                            aria-label={item.key}
                            className="w-56 rounded-md border border-ink/15 bg-surface px-2 py-1 text-sm text-text-primary"
                          />
                        )}
                        {dirty && <span className="text-caption">已改</span>}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="panel-ink p-4">
            <h2 className="mb-3 font-display text-sm text-ochre">仪表盘卡片</h2>
            <div className="flex flex-wrap gap-4 text-xs">
              {Object.entries(DASHBOARD_CARD_LABELS).map(([key, label]) => (
                <label key={key} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={cards.includes(key)}
                    onChange={() => setCards((prev) => toggle(prev, key))}
                    aria-label={`卡片 ${label}`}
                  />
                  {label}
                </label>
              ))}
              {cards
                .filter((card) => !(card in DASHBOARD_CARD_LABELS))
                .map((card) => (
                  <span key={card} className="text-text-muted">
                    {card}（后端已有，页面未登记中文名）
                  </span>
                ))}
            </div>
          </section>

          <section className="panel-ink p-4">
            <h2 className="mb-1 font-display text-sm text-ochre">隐藏模块</h2>
            <p className="mb-3 text-caption text-text-muted">
              勾上 = 从导航隐藏。账号认证（AUTH）与后台（ADMIN）属高影响，只有 OWNER 能提交；
              全部隐藏会回 409。当前 {hidden.length} / {moduleOrder.length} 个被隐藏。
            </p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs md:grid-cols-4">
              {moduleOrder.map((key) => (
                <label key={key} className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={hidden.includes(key)}
                    onChange={() => setHidden((prev) => toggle(prev, key))}
                    aria-label={`隐藏 ${MODULE_KEY_LABELS[key] ?? key}`}
                  />
                  <span
                    className={HIGH_IMPACT_MODULES.has(key) ? 'text-amber-400' : ''}
                    title={key}
                  >
                    {MODULE_KEY_LABELS[key] ?? key}
                  </span>
                </label>
              ))}
            </div>
          </section>

          <section className="panel-ink p-4">
            <h2 className="mb-3 font-display text-sm text-ochre">导航顺序 / 快捷入口</h2>
            <p className="mb-2 text-caption text-text-muted">
              顺序暂只读（拖拽排序还没做），要调整先改后端 layout。
            </p>
            <p className="text-xs text-text-secondary">
              {(layout.navigationModuleOrder ?? []).join(' → ') || '—'}
            </p>
            <div className="mt-3 flex flex-wrap gap-2 text-caption">
              {(layout.quickActions ?? []).length === 0 && <span className="text-text-muted">没有快捷入口</span>}
              {(layout.quickActions ?? []).map((action) => (
                <span key={action.key} className="rounded-sm bg-ink-700 px-1.5 py-0.5 text-text-secondary">
                  {action.key}
                  {action.targetRoute ? ` → ${action.targetRoute}` : ''}
                </span>
              ))}
            </div>
          </section>

          <section className="panel-ink p-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 text-xs text-text-muted">
                <Settings2 size={13} />
                待保存 <span className="font-display text-ochre">{changeCount}</span> 项
              </div>
              <input
                type="text"
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="变更理由（必填，最多 200 字）"
                aria-label="变更理由"
                className="min-w-[240px] flex-1 rounded-md border border-ink/15 bg-surface px-2 py-1.5 text-sm text-text-primary"
              />
              <button
                type="button"
                onClick={save}
                disabled={saving || changeCount === 0}
                className="inline-flex items-center gap-1.5 rounded-md bg-indigo px-4 py-1.5 text-sm text-surface disabled:opacity-40"
              >
                <Save size={13} />
                {saving ? '保存中…' : '保存'}
              </button>
            </div>
            {needsOwner && (
              <p className="mt-2 text-caption text-amber-400">
                这次改动含高影响项，当前账号不是 OWNER 的话会被拒（403/42001）。
              </p>
            )}
            {notice && (
              <p className={`mt-2 text-xs ${notice.ok ? 'text-emerald-400' : 'text-red-400'}`}>{notice.text}</p>
            )}
            {items.length > 0 && items[0].updatedAt && (
              <p className="mt-2 text-caption text-text-muted">
                首次读到的时间戳：<TimeDisplay iso={items[0].updatedAt} />
                （快照来自后端索引，不一定是刚刚）
              </p>
            )}
          </section>
        </div>
      )}
    </PageLayout>
  )
}
