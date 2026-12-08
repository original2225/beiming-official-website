/**
 * 后台操作日志（2026-12-02）。
 *
 * `GET /admin/audit-logs` 早就有，前端一直没有页面 —— 后台做了什么、失败了什么，谁也看不到。
 *
 * 目前直接拉 `pageSize=100` 在前端筛选：这套部署的审计量是几十条量级，
 * 一次取完能给出准确的「成功 / 失败 / 各风险等级」统计；数据涨到几百条以上再改成服务端筛选。
 */

import { Fragment, useEffect, useMemo, useState } from 'react'
import { ScrollText } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getAdminAuditLogs } from '../../api/modules/admin'
import type { AdminAuditLogPage } from '../../types/view-models'
import {
  AUDIT_RESULT_LABELS,
  RISK_LEVEL_LABELS,
  AUDIT_TARGET_LABELS,
  AUDIT_ACTION_LABELS,
  ROLE_LABELS,
  labelOf,
} from '../../constants/adminLabels'

const RISK_TONE: Record<string, string> = {
  LOW: 'text-text-muted',
  MEDIUM: 'text-ochre',
  HIGH: 'text-amber-400',
  CRITICAL: 'text-red-400',
}

const RESULT_TONE: Record<string, string> = {
  SUCCESS: 'text-emerald-400',
  FAILED: 'text-red-400',
}

export function AdminAuditLogsPage() {
  const { data, loading, error, run } = useRequest<AdminAuditLogPage>()
  const [result, setResult] = useState('ALL')
  const [risk, setRisk] = useState('ALL')
  const [moduleFilter, setModuleFilter] = useState('ALL')
  const [expanded, setExpanded] = useState<string | null>(null)

  useEffect(() => {
    run(() => getAdminAuditLogs({ page: 1, pageSize: 100 }))
  }, [run])

  const items = data?.items ?? []

  const stats = useMemo(() => {
    const success = items.filter((item) => item.result === 'SUCCESS').length
    return { total: data?.total ?? items.length, success, failed: items.length - success }
  }, [items, data])

  const modules = useMemo(
    () => Array.from(new Set(items.map((item) => item.sourceModule).filter(Boolean))) as string[],
    [items],
  )

  const visible = items.filter(
    (item) =>
      (result === 'ALL' || item.result === result) &&
      (risk === 'ALL' || item.riskLevel === risk) &&
      (moduleFilter === 'ALL' || item.sourceModule === moduleFilter),
  )

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="录" />
          <h1 className="font-display text-2xl text-indigo">操作日志</h1>
        </div>
        <InkStroke />
      </div>

      {loading && <LoadingState />}
      {error && <div className="panel-ink p-4 text-sm text-red-400">{error.message}</div>}

      {data && (
        <>
          <div className="mb-5 grid grid-cols-3 gap-3">
            <div className="panel-ink p-4">
              <p className="font-display text-2xl text-indigo">{stats.total}</p>
              <p className="mt-1 text-xs text-text-muted">审计总数</p>
            </div>
            <div className="panel-ink p-4">
              <p className="font-display text-2xl text-emerald-400">{stats.success}</p>
              <p className="mt-1 text-xs text-text-muted">成功</p>
            </div>
            <div className="panel-ink p-4">
              <p className="font-display text-2xl text-red-400">{stats.failed}</p>
              <p className="mt-1 text-xs text-text-muted">失败</p>
            </div>
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <label className="text-text-muted" htmlFor="audit-result">结果</label>
            <select
              id="audit-result"
              value={result}
              onChange={(event) => setResult(event.target.value)}
              className="rounded-md border border-ink/15 bg-surface px-2 py-1 text-sm text-text-primary"
            >
              <option value="ALL">全部</option>
              <option value="SUCCESS">成功</option>
              <option value="FAILED">失败</option>
            </select>

            <label className="text-text-muted" htmlFor="audit-risk">风险</label>
            <select
              id="audit-risk"
              value={risk}
              onChange={(event) => setRisk(event.target.value)}
              className="rounded-md border border-ink/15 bg-surface px-2 py-1 text-sm text-text-primary"
            >
              <option value="ALL">全部</option>
              <option value="LOW">低</option>
              <option value="MEDIUM">中</option>
              <option value="HIGH">高</option>
              <option value="CRITICAL">严重</option>
            </select>

            <label className="text-text-muted" htmlFor="audit-module">模块</label>
            <select
              id="audit-module"
              value={moduleFilter}
              onChange={(event) => setModuleFilter(event.target.value)}
              className="rounded-md border border-ink/15 bg-surface px-2 py-1 text-sm text-text-primary"
            >
              <option value="ALL">全部（{modules.length}）</option>
              {modules.map((moduleKey) => (
                <option key={moduleKey} value={moduleKey}>{moduleKey}</option>
              ))}
            </select>

            <span className="text-text-muted">显示 {visible.length} 条</span>
          </div>

          {visible.length === 0 ? (
            <EmptyState text="这条筛选下没有记录" />
          ) : (
            <div className="panel-ink overflow-x-auto p-2">
              <table className="w-full text-left text-xs">
                <thead className="text-text-muted">
                  <tr className="border-b border-ink/10">
                    <th className="py-2 pr-3">时间</th>
                    <th className="py-2 pr-3">动作</th>
                    <th className="py-2 pr-3">目标</th>
                    <th className="py-2 pr-3">执行人</th>
                    <th className="py-2 pr-3">结果</th>
                    <th className="py-2 pr-3">风险</th>
                    <th className="py-2" />
                  </tr>
                </thead>
                <tbody className="text-text-secondary">
                  {visible.map((log) => (
                    <Fragment key={log.id}>
                      <tr className="border-b border-ink/5">
                        <td className="py-2 pr-3 whitespace-nowrap">
                          {log.createdAt ? <TimeDisplay iso={log.createdAt} /> : '—'}
                        </td>
                        <td className="py-2 pr-3 text-caption">
                          {/* 动作码译成中文，原码挂 title —— 排查问题是按
                              `ADMIN_SETTINGS_UPDATED` 这类串去搜索的，别丢。 */}
                          <span title={log.action ?? undefined}>
                            {labelOf(AUDIT_ACTION_LABELS, log.action)}
                          </span>
                        </td>
                        <td className="py-2 pr-3">
                          {labelOf(AUDIT_TARGET_LABELS, log.targetType)}
                          {log.targetId ? ` · ${log.targetId}` : ''}
                        </td>
                        <td className="py-2 pr-3">
                          {log.actorDisplayName ?? log.actorUserId ?? '—'}
                          {log.actorRole ? `（${labelOf(ROLE_LABELS, log.actorRole)}）` : ''}
                        </td>
                        <td className={`py-2 pr-3 ${RESULT_TONE[log.result ?? ''] ?? 'text-text-muted'}`}>
                          {labelOf(AUDIT_RESULT_LABELS, log.result)}
                        </td>
                        <td className={`py-2 pr-3 ${RISK_TONE[log.riskLevel ?? ''] ?? 'text-text-muted'}`}>
                          {labelOf(RISK_LEVEL_LABELS, log.riskLevel)}
                        </td>
                        <td className="py-2 text-right">
                          <button
                            type="button"
                            onClick={() => setExpanded(expanded === log.id ? null : log.id)}
                            className="text-caption text-text-muted hover:text-text-primary"
                          >
                            {expanded === log.id ? '收起' : '详情'}
                          </button>
                        </td>
                      </tr>
                      {expanded === log.id && (
                        <tr key={`${log.id}-detail`} className="border-b border-ink/5 bg-surface-light/40">
                          <td colSpan={7} className="px-3 py-2">
                            <dl className="grid grid-cols-1 gap-x-6 gap-y-1 text-caption md:grid-cols-2">
                              <div>
                                <dt className="text-text-muted">请求 ID</dt>
                                <dd className="break-all font-mono">{log.requestId ?? '—'}</dd>
                              </div>
                              <div>
                                <dt className="text-text-muted">来源模块</dt>
                                <dd>{log.sourceModule ?? '—'}</dd>
                              </div>
                              <div>
                                <dt className="text-text-muted">原因摘要</dt>
                                <dd>{log.reasonSummary ?? '—'}</dd>
                              </div>
                              <div>
                                <dt className="text-text-muted">失败原因</dt>
                                <dd className={log.failureReason ? 'text-red-400' : ''}>
                                  {log.failureReason ?? '—'}
                                </dd>
                              </div>
                            </dl>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="mt-6 flex items-center gap-1.5 text-caption text-text-muted">
            <ScrollText size={12} />
            审计只读：这里不提供删除或改写入口，改数据必须回源模块走带审计的写接口。
          </p>
        </>
      )}
    </PageLayout>
  )
}
