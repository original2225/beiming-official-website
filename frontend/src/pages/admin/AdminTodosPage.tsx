/**
 * 后台待办中心（2026-12-02）。
 *
 * 数据来自 `GET /admin/todos`（由各模块自己上报的 todo 索引），这里只做归类与跳转，
 * 不在前端编造「已处理」状态 —— 后端给的 status 目前全是 READ_ONLY，页面就照实写只读。
 *
 * 跳转有一个坑：`targetRoute` 是后端按自己的模块结构给的（`/admin/alerting`、`/admin/auth`…），
 * 前端并没有这些路由，直接 <Link> 过去就是 404。所以先用 ROUTES 判断可达性，
 * 不可达就落到该模块的详情形（`/admin/modules/{moduleKey}`），至少能看见这个待办属于谁。
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ListChecks } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getAdminTodos } from '../../api/modules/admin'
import { TODO_TYPE_LABELS, TODO_SOURCE_LABELS, MODULE_KEY_LABELS, labelOf } from '../../constants/adminLabels'
import { ROUTES } from '../../constants/routes'
import type { AdminTodoView } from '../../types/view-models'

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW'] as const

const SEVERITY_STYLE: Record<string, { label: string; dot: string; text: string }> = {
  CRITICAL: { label: '严重', dot: 'bg-red-500', text: 'text-red-400' },
  HIGH: { label: '高', dot: 'bg-amber-400', text: 'text-amber-400' },
  MEDIUM: { label: '中', dot: 'bg-ochre', text: 'text-ochre' },
  LOW: { label: '低', dot: 'bg-text-muted', text: 'text-text-muted' },
}

const KNOWN_ROUTES = new Set<string>(Object.values(ROUTES).map(String))

/** 后端给的 targetRoute 不一定在这套前端里存在：可达就用，不可达落到模块详情。 */
function targetHref(todo: AdminTodoView): string {
  if (todo.targetRoute && KNOWN_ROUTES.has(todo.targetRoute)) {
    return todo.targetRoute
  }
  return `/admin/modules/${encodeURIComponent(todo.sourceModule ?? '')}`
}

export function AdminTodosPage() {
  const { data, loading, error, run } = useRequest<{ items: AdminTodoView[]; total: number }>()
  const [severity, setSeverity] = useState<string>('ALL')
  const [moduleFilter, setModuleFilter] = useState<string>('ALL')

  useEffect(() => {
    // 一次取完：待办是索引数据，22 条量级。pageSize 上限是 100（超了后端回 400/40002
    // 「invalid number range」），所以别写 200。
    run(() => getAdminTodos({ page: 1, pageSize: 100 }))
  }, [run])

  const items = data?.items ?? []

  const counts = useMemo(() => {
    const map: Record<string, number> = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0 }
    for (const item of items) {
      const key = item.severity ?? 'LOW'
      map[key] = (map[key] ?? 0) + 1
    }
    return map
  }, [items])

  const modules = useMemo(
    () => Array.from(new Set(items.map((item) => item.sourceModule).filter(Boolean))) as string[],
    [items],
  )

  const visible = items.filter(
    (item) =>
      (severity === 'ALL' || item.severity === severity) &&
      (moduleFilter === 'ALL' || item.sourceModule === moduleFilter),
  )

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="办" />
          <h1 className="font-display text-2xl text-indigo">待办中心</h1>
        </div>
        <InkStroke />
      </div>

      {loading && <LoadingState />}
      {error && <div className="panel-ink p-4 text-sm text-red-400">{error.message}</div>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-3 mb-5 md:grid-cols-4">
            <button
              type="button"
              onClick={() => setSeverity('ALL')}
              className={`panel-ink p-4 text-left ${severity === 'ALL' ? 'ring-1 ring-indigo' : ''}`}
            >
              <p className="font-display text-2xl text-indigo">{data.total ?? items.length}</p>
              <p className="text-xs text-text-muted mt-1">全部待办</p>
            </button>
            {SEVERITY_ORDER.map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setSeverity(severity === key ? 'ALL' : key)}
                className={`panel-ink p-4 text-left ${severity === key ? 'ring-1 ring-indigo' : ''}`}
              >
                <p className={`font-display text-2xl ${SEVERITY_STYLE[key].text}`}>{counts[key] ?? 0}</p>
                <p className="text-xs text-text-muted mt-1">{SEVERITY_STYLE[key].label}</p>
              </button>
            ))}
          </div>

          <div className="mb-4 flex flex-wrap items-center gap-3 text-sm">
            <label className="text-text-muted" htmlFor="todo-module">
              模块
            </label>
            <select
              id="todo-module"
              value={moduleFilter}
              onChange={(event) => setModuleFilter(event.target.value)}
              className="rounded-md border border-ink/15 bg-surface px-2 py-1 text-sm text-text-primary"
            >
              <option value="ALL">全部（{modules.length}）</option>
              {modules.map((moduleKey) => (
                <option key={moduleKey} value={moduleKey}>
                  {moduleKey}
                </option>
              ))}
            </select>
            <span className="text-text-muted">
              当前显示 {visible.length} 条
              {severity !== 'ALL' ? ` · 只看${SEVERITY_STYLE[severity]?.label}` : ''}
            </span>
          </div>

          {visible.length === 0 ? (
            <EmptyState text="这条筛选下没有待办" />
          ) : (
            <ul className="space-y-2">
              {visible.map((todo) => {
                const style = SEVERITY_STYLE[todo.severity ?? 'LOW'] ?? SEVERITY_STYLE.LOW
                return (
                  <li key={todo.todoId} className="panel-ink flex items-start gap-3 p-4">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${style.dot}`} aria-hidden />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-2">
                        <span className="font-display text-sm text-text-primary">
                          {TODO_SOURCE_LABELS[todo.sourceType ?? '']?.title ?? todo.title}
                        </span>
                        <span className={`text-caption ${style.text}`}>{style.label}</span>
                        <span className="text-caption text-text-muted">
                          {labelOf(MODULE_KEY_LABELS, todo.sourceModule)}
                        </span>
                        {todo.readOnly && (
                          <span className="rounded-sm bg-ink-700 px-1.5 py-0.5 text-caption text-text-muted">
                            只读
                          </span>
                        )}
                      </div>
                      {todo.summary && (
                        <p className="mt-1 text-xs text-text-secondary">
                          {TODO_SOURCE_LABELS[todo.sourceType ?? '']?.summary ?? todo.summary}
                        </p>
                      )}
                      <p className="mt-1 text-caption text-text-muted">
                        <span title={todo.sourceType ?? undefined}>
                          {labelOf(TODO_TYPE_LABELS, todo.sourceType)}
                        </span>
                        {todo.targetApi ? ` · ${todo.targetApi}` : ''}
                      </p>
                    </div>
                    <Link
                      to={targetHref(todo)}
                      className="shrink-0 rounded-md border border-ink/15 px-3 py-1 text-xs text-text-secondary hover:text-text-primary"
                    >
                      去处理
                    </Link>
                  </li>
                )
              })}
            </ul>
          )}

          <p className="mt-6 flex items-center gap-1.5 text-caption text-text-muted">
            <ListChecks size={12} />
            待办来自各模块的索引，状态只读；处理动作要在源模块里做。
          </p>
        </>
      )}
    </PageLayout>
  )
}
