/**
 * 单模块详情（2026-12-02）。
 *
 * `GET /admin/modules/{moduleKey}` 比列表多给 capabilities 与完整 health。
 * 这里的生产差距（`productionGaps`）不隐藏：后台最怕的就是「看起来好了」。
 */

import { useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getAdminModule } from '../../api/modules/admin'
import type { AdminModuleDetailView } from '../../types/view-models'

const RISK_TONE: Record<string, string> = {
  LOW: 'text-emerald-400',
  MEDIUM: 'text-ochre',
  HIGH: 'text-amber-400',
  CRITICAL: 'text-red-400',
}

/**
 * 健康快照是不是过期了。
 *
 * 后端 `health` 的 status 每次请求都实时算，`lastCheckedAt` 也回填本次请求时刻（2026-12-02 起；
 * 之前写死成常量 `2026-05-22T12:00:00Z`）。所以正常情况下这里永远不该判过期 ——
 * 一旦判成过期，说明后端返回的是历史索引快照，页面必须把这一点说出来，
 * 否则「存储 IN_MEMORY / 端口 8101」看起来像是此刻实测的。
 */
function snapshotStale(lastCheckedAt?: string): { stale: boolean; days: number } {
  if (!lastCheckedAt) return { stale: true, days: -1 }
  const checked = new Date(lastCheckedAt).getTime()
  if (Number.isNaN(checked)) return { stale: true, days: -1 }
  const days = Math.floor((Date.now() - checked) / 86_400_000)
  return { stale: days > 1, days }
}

export function AdminModuleDetailPage() {
  const { moduleKey = '' } = useParams()
  const { data, loading, error, run } = useRequest<AdminModuleDetailView>()

  useEffect(() => {
    if (moduleKey) run(() => getAdminModule(moduleKey))
  }, [run, moduleKey])

  const health = data?.health
  const capabilities = data?.capabilities ?? []
  const gaps = health?.productionGaps ?? []

  return (
    <PageLayout variant="admin">
      <Link to="/admin/modules" className="mb-4 inline-flex items-center gap-1 text-xs text-text-muted hover:text-text-primary">
        <ArrowLeft size={12} /> 模块状态
      </Link>

      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="块" />
          <h1 className="font-display text-2xl text-indigo">{data?.name ?? moduleKey}</h1>
        </div>
        <InkStroke />
      </div>

      {loading && <LoadingState />}
      {error && <div className="panel-ink p-4 text-sm text-red-400">{error.message}</div>}

      {data && (
        <>
          <div className="panel-ink mb-4 p-4">
            <p className="text-sm text-text-secondary">{data.description ?? '（后端没给描述）'}</p>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-xs md:grid-cols-4">
              <div>
                <dt className="text-text-muted">状态</dt>
                <dd className="text-text-primary">{data.status}</dd>
              </div>
              <div>
                <dt className="text-text-muted">已实现</dt>
                <dd className={data.implemented ? 'text-emerald-400' : 'text-red-400'}>
                  {data.implemented ? '是' : '否'}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">待运</dt>
                <dd className={data.enabled ? 'text-emerald-400' : 'text-text-muted'}>
                  {data.enabled ? '启用' : '停用'}
                </dd>
              </div>
              <div>
                <dt className="text-text-muted">待办</dt>
                <dd className="text-ochre">{data.badgeCount ?? 0}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-text-muted">目标 API</dt>
                <dd className="break-all font-mono text-[11px] text-text-secondary">{data.targetApiBase ?? '—'}</dd>
              </div>
              <div className="col-span-2">
                <dt className="text-text-muted">可用角色</dt>
                <dd className="text-text-secondary">{(data.requiredRoles ?? []).join(' / ') || '—'}</dd>
              </div>
            </dl>
          </div>

          <section className="panel-ink mb-4 p-4">
            <h2 className="mb-3 font-display text-sm text-ochre">健康</h2>
            {!health ? (
              <p className="text-xs text-text-muted">后端没有返回健康快照。</p>
            ) : (
              <>
                <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-xs md:grid-cols-4">
                  <div>
                    <dt className="text-text-muted">状态</dt>
                    <dd className="text-text-primary">{health.status ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">存储</dt>
                    <dd className={health.storageMode === 'POSTGRESQL' ? 'text-emerald-400' : 'text-amber-400'}>
                      {health.storageMode ?? '—'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">认证模式</dt>
                    <dd className="text-text-secondary">{health.authMode ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">延迟</dt>
                    <dd className="text-text-secondary">{health.latencyMs != null ? `${health.latencyMs} ms` : '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">端口</dt>
                    <dd className="text-text-secondary">{health.port ?? '—'}</dd>
                  </div>
                  <div>
                    <dt className="text-text-muted">降级</dt>
                    <dd className={health.degraded ? 'text-amber-400' : 'text-text-secondary'}>
                      {health.degraded ? '是' : '否'}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-text-muted">上次检查</dt>
                    <dd className="text-text-secondary">{health.lastCheckedAt ?? '—'}</dd>
                  </div>
                </dl>
                {(() => {
                  const snapshot = snapshotStale(health.lastCheckedAt)
                  if (!snapshot.stale) return null
                  return (
                    <p className="mt-3 text-xs text-amber-400">
                      这份健康快照
                      {snapshot.days >= 0 ? `停在 ${snapshot.days} 天前` : '没有可用的检查时间'}
                      ，不是本次请求的时刻。后端每次请求都会实时计算模块状态、并把这次请求的时刻写进
                      lastCheckedAt，所以这里出现旧值说明返回的是历史索引快照 ——
                      上面的端口 / 存储状态不代表此刻的实际运行情况。
                    </p>
                  )
                })()}
                {health.degradeReason && (
                  <p className="mt-3 text-xs text-amber-400">降级原因：{health.degradeReason}</p>
                )}
                {gaps.length > 0 && (
                  <div className="mt-3">
                    <p className="text-xs text-text-muted">还没补齐的生产差距</p>
                    <ul className="mt-1 list-inside list-disc text-xs text-amber-400">
                      {gaps.map((gap) => (
                        <li key={gap}>{gap}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </section>

          <section className="panel-ink p-4">
            <h2 className="mb-3 font-display text-sm text-ochre">能力（{capabilities.length}）</h2>
            {capabilities.length === 0 ? (
              <EmptyState text="没有登记能力" />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="text-text-muted">
                    <tr className="border-b border-ink/10">
                      <th className="py-2 pr-3">Key</th>
                      <th className="py-2 pr-3">类型</th>
                      <th className="py-2 pr-3">名称</th>
                      <th className="py-2 pr-3">风险</th>
                      <th className="py-2 pr-3">可用</th>
                      <th className="py-2">目标</th>
                    </tr>
                  </thead>
                  <tbody className="text-text-secondary">
                    {capabilities.map((capability) => (
                      <tr key={capability.key} className="border-b border-ink/5">
                        <td className="py-2 pr-3 font-mono text-[11px]">{capability.key}</td>
                        <td className="py-2 pr-3">{capability.type ?? '—'}</td>
                        <td className="py-2 pr-3">{capability.label ?? '—'}</td>
                        <td className={`py-2 pr-3 ${RISK_TONE[capability.riskLevel ?? ''] ?? 'text-text-muted'}`}>
                          {capability.riskLevel ?? '—'}
                        </td>
                        <td className={`py-2 pr-3 ${capability.available ? 'text-emerald-400' : 'text-red-400'}`}>
                          {capability.available ? '是' : '否'}
                        </td>
                        <td className="py-2 break-all font-mono text-[11px] text-text-muted">
                          {capability.targetApi ?? capability.targetRoute ?? '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}
    </PageLayout>
  )
}
