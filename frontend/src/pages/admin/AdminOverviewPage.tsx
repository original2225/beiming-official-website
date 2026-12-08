/**
 * 后台概览 — 指标看板 + 待办入口
 */

import { useEffect } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getAdminOverview } from '../../api/modules/admin'
import type { AdminOverviewView } from '../../types/view-models'
import { MODULE_KEY_LABELS, MODULE_STATUS_LABELS, METRIC_LABELS, EXECUTOR_STATUS_LABELS, labelOf } from '../../constants/adminLabels'

/** 指标值：后端给 number | null；null 表示源模块降级、当前聚合值不可用，不能画成 0。 */
function metricText(value: number | null | undefined, unit?: string) {
  if (value === null || value === undefined) return '—'
  const text = Number.isInteger(value) ? String(value) : value.toFixed(1)
  return unit && unit !== 'count' ? `${text} ${unit}` : text
}

export function AdminOverviewPage() {
  const { data: overview, loading, run } = useRequest<AdminOverviewView>()

  const todo = overview?.todoSummary
  const metrics = overview?.metrics ?? []
  const modules = overview?.modules ?? []

  useEffect(() => { run(() => getAdminOverview()) }, [run])

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="管" />
          <h1 className="font-display text-2xl text-indigo">后台概览</h1>
        </div>
        <InkStroke />
      </div>
      {loading && <LoadingState />}

      {overview && (
        <>
          {todo && (
            <div className="grid grid-cols-3 gap-4 mb-6">
              <div className="panel-ink p-4 text-center">
                <p className="font-display text-2xl text-ochre">{todo.total ?? 0}</p>
                <p className="text-xs text-text-muted mt-1">待办总数</p>
              </div>
              <div className="panel-ink p-4 text-center">
                <p className="font-display text-2xl text-red-400">{todo.critical ?? 0}</p>
                <p className="text-xs text-text-muted mt-1">严重</p>
              </div>
              <div className="panel-ink p-4 text-center">
                <p className="font-display text-2xl text-amber-400">{todo.high ?? 0}</p>
                <p className="text-xs text-text-muted mt-1">高</p>
              </div>
            </div>
          )}

          {metrics.length > 0 && (
            <section className="mb-6">
              <h2 className="mb-3 text-sm font-medium text-text-secondary">指标</h2>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {metrics.slice(0, 8).map((m) => (
                  <div key={m.metricKey} className={`panel-ink p-4 ${m.degraded ? 'opacity-60' : ''}`}>
                    <p className="font-display text-lg text-ochre">
                      {metricText(m.value, m.unit)}
                    </p>
                    <p className="mt-1 truncate text-caption text-text-muted" title={m.label}>
                      {METRIC_LABELS[m.metricKey] ?? m.label}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section>
            <h2 className="mb-3 text-sm font-medium text-text-secondary">
              模块状态（{modules.length}）
            </h2>
            {modules.length === 0
              ? <EmptyState text="暂无模块索引" />
              : (
                <div className="grid grid-cols-2 gap-2 md:grid-cols-3">
                  {modules.map((m) => (
                    <div key={m.moduleKey} className="flex items-center justify-between rounded-md border border-ink/10 px-3 py-2">
                      <span className="truncate text-sm text-text-primary">
                        {MODULE_KEY_LABELS[m.moduleKey] ?? m.name}
                      </span>
                      <span className={`ml-2 shrink-0 text-caption ${
                        m.status === 'AVAILABLE' ? 'text-emerald-400'
                          : m.status === 'DEGRADED' ? 'text-amber-400'
                            : 'text-text-muted'
                      }`}>
                        {labelOf(MODULE_STATUS_LABELS, m.status)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
          </section>

          {overview.externalExecutorStatus && (
            <p className="mt-6 text-caption text-text-muted">
              外部执行器：{labelOf(EXECUTOR_STATUS_LABELS, overview.externalExecutorStatus)}
              {overview.generatedAt ? ` · 生成于 ${overview.generatedAt}` : ''}
            </p>
          )}
        </>
      )}
    </PageLayout>
  )
}
