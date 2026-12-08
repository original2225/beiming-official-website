/**
 * 后台模块状态（2026-12-02）。
 *
 * `GET /admin/modules` 给的是模块索引 + 健康快照。这里把后端老实交代的东西全放出来：
 * `storageMode`（是不是真的落了库）、`degraded`、`productionGaps`（还差什么才算生产可用）。
 *
 * 藏掉这些，后台就会变成一句「一切正常」的假话 —— 而 `IN_MEMORY` 重启即丢这件事，
 * 恰恰是最该被看见的。
 */

import { useEffect } from 'react'
import { Link } from 'react-router-dom'
import { Boxes } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getAdminModules } from '../../api/modules/admin'
import type { AdminModuleListResponse, AdminModuleSummary } from '../../types/view-models'
import { MODULE_KEY_LABELS, MODULE_STATUS_LABELS, STORAGE_MODE_LABELS, labelOf } from '../../constants/adminLabels'

function statusTone(status?: string): string {
  if (status === 'AVAILABLE') return 'text-emerald-400'
  if (status === 'DEGRADED') return 'text-amber-400'
  if (status === 'UNAVAILABLE' || status === 'ERROR') return 'text-red-400'
  return 'text-text-muted'
}

/** 卡片上只看最关键的两件事：存储是不是内存、健康是不是降级。 */
function storageTone(storageMode?: string): string {
  if (!storageMode) return 'text-text-muted'
  return storageMode === 'POSTGRESQL' ? 'text-emerald-400' : 'text-amber-400'
}

export function AdminModulesPage() {
  const { data, loading, error, run } = useRequest<AdminModuleListResponse>()

  useEffect(() => {
    run(() => getAdminModules())
  }, [run])

  const modules: AdminModuleSummary[] = data?.items ?? []

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="块" />
          <h1 className="font-display text-2xl text-indigo">模块状态</h1>
        </div>
        <InkStroke />
      </div>

      {loading && <LoadingState />}

      {!loading && error && (
        <ErrorState message="模块索引取不到，请稍后再试。" onRetry={() => run(() => getAdminModules())} />
      )}

      {!loading && !error && data && (modules.length === 0 ? (
        <EmptyState text="没有模块索引" />
      ) : (
        <>
          <p className="mb-3 text-xs text-text-muted">
            共 {modules.length} 个模块。点进去看能力清单、健康快照和还没补齐的生产差距。
          </p>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
            {modules.map((module) => {
              const health = (module as AdminModuleSummary & {
                health?: { storageMode?: string; degraded?: boolean; status?: string }
              }).health
              return (
                <Link
                  key={module.moduleKey}
                  to={`/admin/modules/${encodeURIComponent(module.moduleKey)}`}
                  className="panel-ink block p-4 transition-colors hover:border-ink/25"
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-display text-sm text-text-primary">
                      {MODULE_KEY_LABELS[module.moduleKey] ?? module.name}
                    </span>
                    <span className={`text-caption ${statusTone(module.status)}`}>
                      {labelOf(MODULE_STATUS_LABELS, module.status)}
                    </span>
                  </div>
                  <p className="mt-1 text-caption text-text-muted">{module.moduleKey}</p>
                  {module.description && (
                    <p className="mt-2 line-clamp-2 text-xs text-text-secondary">
                      {/* 后端 21 个模块的 description 全是 "X management entry." 这种
                          模板英文，没有信息量。识别出模板就按中文名重写一句，
                          真给了别的描述（比如以后填了实际职责）就照原文显示。 */}
                      {/ management entry\.?$/i.test(module.description)
                        ? `${MODULE_KEY_LABELS[module.moduleKey] ?? module.name} 管理入口。`
                        : module.description}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
                    <span className={module.implemented ? 'text-text-secondary' : 'text-red-400'}>
                      {module.implemented ? '已实现' : '未实现'}
                    </span>
                    {health?.storageMode && (
                      <span
                        className={storageTone(health.storageMode)}
                        title={health.storageMode}
                      >
                        {labelOf(STORAGE_MODE_LABELS, health.storageMode)}
                      </span>
                    )}
                    {health?.degraded && <span className="text-amber-400">降级</span>}
                    {(module.badgeCount ?? 0) > 0 && (
                      <span className="text-ochre">待办 {module.badgeCount}</span>
                    )}
                  </div>
                </Link>
              )
            })}
          </div>
          <p className="mt-6 flex items-center gap-1.5 text-caption text-text-muted">
            <Boxes size={12} />
            标「内存态」的模块，数据没落库，容器重启就没了。
          </p>
        </>
      ))}
    </PageLayout>
  )
}
