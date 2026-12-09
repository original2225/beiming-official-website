/**
 * 邀请码管理 — 后台邀请码列表 + 新建 + 禁用
 *
 * 2026-11-26 花蝉提的：注册失败只说「请稍后重试」时，用户既不知道
 * 是哪一步错了，也不知道去哪拿可用的码。这个页面让管理员能一眼看到
 * 每个码的类型、剩余次数、状态，并把新码发给需要的人。
 *
 * 权限：后端 requireAdmin 只放行 ADMIN / OWNER，普通用户看不到入口。
 */

import { useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { DataTable } from '../../components/data-display/DataTable'
import { Pagination } from '../../components/data-display/Pagination'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { INVITE_TYPE_LABELS, labelOf } from '../../constants/adminLabels'
import { usePagination } from '../../hooks/usePagination'
import {
  getAdminInvitations,
  createInvitation,
  disableInvitation,
  getInvitationUsageRecords,
} from '../../api/modules/admin'
import { ApiError } from '../../types/api'
import type { InvitationUsageView } from '../../types/view-models'
import { describeApiError } from '../../api/errorMessages'

export interface InvitationRow {
  id: string
  codePrefix: string
  type: string
  status: string
  boundRoles: string[]
  boundPermissions: string[]
  maxUses: number
  usedCount: number
  expiresAt: string | null
  createdBy: string
  createdAt: string
  disabledAt: string | null
}

interface InvitationPage {
  items: InvitationRow[]
  total: number
  page: number
  pageSize: number
}

const STATUS_LABEL: Record<string, string> = {
  ACTIVE: '可用',
  DISABLED: '已停用',
  EXPIRED: '已过期',
  EXHAUSTED: '已用尽',
}

// StatusBadge 只认 DRAFT/ACTIVE/PUBLISHED/OFFLINE/ARCHIVED/DELETED 六种，
// 邀请码的 EXHAUSTED / EXPIRED 不在其中，所以自己画一个。
const STATUS_STYLE: Record<string, string> = {
  ACTIVE: 'border-jade/40 text-jade',
  EXHAUSTED: 'border-ochre/40 text-ochre',
  EXPIRED: 'border-cinnabar/40 text-cinnabar',
  DISABLED: 'border-cinnabar/40 text-cinnabar',
}

function InvitationStatus({ status }: { status: string }) {
  return (
    <span
      className={`inline-block px-2 py-0.5 text-xs font-display rounded-sm border ${STATUS_STYLE[status] ?? 'border-ink-600 text-text-muted'}`}
    >
      {STATUS_LABEL[status] ?? status}
    </span>
  )
}

/** CSV 单元格：含逗号、引号或换行时按 RFC 4180 加引号并转义内部引号。 */
function csvCell(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/** ISO 时间截到分钟；没有值写「不过期」，不用空串假装有值。 */
function timeText(value: string | null): string {
  if (!value) return '不过期'
  return value.includes('T') ? value.slice(0, 16).replace('T', ' ') : value
}

/**
 * 生成邀请码 CSV。
 * 「码」这一列是列表接口给的 codePrefix —— 管理端列表不返回明文码（明文只在创建时回一次），
 * 因此表头写明「码（前缀）」，不拿前缀冒充完整码。
 */
function buildInvitationsCsv(rows: InvitationRow[]): string {
  const header = ['码（前缀）', '类型', '状态', '已用/上限', '创建时间', '过期时间']
  const lines = rows.map((row) => [
    row.codePrefix,
    row.type,
    STATUS_LABEL[row.status] ?? row.status,
    `${row.usedCount}/${row.maxUses}`,
    timeText(row.createdAt),
    timeText(row.expiresAt),
  ])
  // 开头 BOM 是给 Excel 认 UTF-8 的，少了中文会乱码。
  return '\uFEFF' + [header, ...lines].map((cells) => cells.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

/** 文件名用本地日期，不能用 toISOString：北京时间凌晨 0-8 点会差一天。 */
function todayStamp(): string {
  const now = new Date()
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

function downloadCsv(content: string, filename: string) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function AdminInvitationsPage() {
  const { page, pageSize, goTo, reset } = usePagination()
  const { data, loading, error, run } = useRequest<InvitationPage>()
  const [statusFilter, setStatusFilter] = useState('')
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  const [exporting, setExporting] = useState(false)

  // 使用记录：每次只展开一张码，点同一行再点一次收起。
  const [usageFor, setUsageFor] = useState<InvitationRow | null>(null)
  const [usageRows, setUsageRows] = useState<InvitationUsageView[]>([])
  const [usageTotal, setUsageTotal] = useState(0)
  const [usageLoading, setUsageLoading] = useState(false)
  const [usageErr, setUsageErr] = useState('')

  // 新建表单
  const [showCreate, setShowCreate] = useState(false)
  const [newType, setNewType] = useState<'PLAYER' | 'ADMIN'>('PLAYER')
  const [newMaxUses, setNewMaxUses] = useState('10')
  const [newReason, setNewReason] = useState('')
  const [creating, setCreating] = useState(false)

  const reload = () => {
    run(() =>
      getAdminInvitations({
        page,
        pageSize,
        ...(statusFilter ? { status: statusFilter } : {}),
      }) as Promise<InvitationPage>,
    )
  }

  useEffect(() => {
    reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, pageSize, statusFilter])

  const rows = data?.items ?? []

  const handleCreate = async () => {
    setErr('')
    setMsg('')
    const maxUses = Number(newMaxUses)
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 1000) {
      setErr('可用次数需为 1-1000 的整数')
      return
    }
    if (!newReason.trim()) {
      setErr('请填写创建原因（会写进审计日志）')
      return
    }
    setCreating(true)
    try {
      const created = (await createInvitation({
        type: newType,
        boundRoles: newType === 'ADMIN' ? ['ADMIN'] : ['USER'],
        boundPermissions: [],
        maxUses,
        reason: newReason.trim(),
      })) as { rawCode?: string; code?: string; invitation?: { codePrefix?: string } }

      // 明文码字段是 rawCode（文档：成功返回 invitation + rawCode，之后只回 codePrefix）。
      // 只在创建这一刻出现，务必提示管理员立刻复制保存。
      const plain = created?.rawCode ?? created?.code
      setMsg(
        plain
          ? `已生成邀请码：${plain}（只显示这一次，请立即复制保存）`
          : '邀请码已创建',
      )
      setShowCreate(false)
      setNewReason('')
      reload()
    } catch (e) {
      setErr(e instanceof ApiError ? describeApiError(e.code, e.message) : '创建失败，请稍后重试')
    } finally {
      setCreating(false)
    }
  }

  const handleDisable = async (row: InvitationRow) => {
    const reason = window.prompt(`停用邀请码 ${row.codePrefix}… 的原因（会写进审计日志）：`)
    if (!reason || !reason.trim()) return
    setErr('')
    setMsg('')
    try {
      await disableInvitation(row.id, { reason: reason.trim() })
      setMsg('邀请码已停用')
      reload()
    } catch (e) {
      setErr(e instanceof ApiError ? describeApiError(e.code, e.message) : '停用失败，请稍后重试')
    }
  }

  /**
   * 导出当前筛选条件下的全部记录，而不是只看得到的这一页。
   * 列表接口 pageSize 上限 100，所以按页循环取完再生成 CSV；循环上限 50 页防止 total 恒大时死循环。
   */
  const handleExport = async () => {
    setErr('')
    setMsg('')
    setExporting(true)
    try {
      const collected: InvitationRow[] = []
      let nextPage = 1
      let total = 0
      do {
        const result = (await getAdminInvitations({
          page: nextPage,
          pageSize: 100,
          ...(statusFilter ? { status: statusFilter } : {}),
        })) as InvitationPage
        const items = result?.items ?? []
        collected.push(...items)
        total = result?.total ?? collected.length
        if (!items.length) break
        nextPage += 1
      } while (collected.length < total && nextPage <= 50)

      if (!collected.length) {
        setMsg('当前筛选条件下没有可导出的邀请码')
        return
      }

      const suffix = statusFilter ? `-${STATUS_LABEL[statusFilter] ?? statusFilter}` : ''
      downloadCsv(buildInvitationsCsv(collected), `邀请码-${todayStamp()}${suffix}.csv`)
      setMsg(`已导出 ${collected.length} 条邀请码（当前筛选的全部记录）`)
    } catch (e) {
      setErr(e instanceof ApiError ? describeApiError(e.code, e.message) : '导出失败，请稍后重试')
    } finally {
      setExporting(false)
    }
  }

  const closeUsage = () => {
    setUsageFor(null)
    setUsageRows([])
    setUsageErr('')
  }

  const openUsage = async (row: InvitationRow) => {
    if (usageFor?.id === row.id) {
      closeUsage()
      return
    }
    setUsageFor(row)
    setUsageRows([])
    setUsageTotal(0)
    setUsageErr('')
    setUsageLoading(true)
    try {
      const result = await getInvitationUsageRecords(row.id, { page: 1, pageSize: 100 })
      setUsageRows(result?.items ?? [])
      setUsageTotal(result?.total ?? 0)
    } catch (e) {
      setUsageErr(e instanceof ApiError ? describeApiError(e.code, e.message) : '使用记录加载失败，请稍后重试')
    } finally {
      setUsageLoading(false)
    }
  }

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="码" />
          {/* 2026-12-10：原 text-xl(20px) 是全后台唯一离群值——其余 17 个后台页的 h1 都是
              text-2xl(24px)=视觉尺度 h3 档。20px 不在七级字号表里，且同一屏里它比同级页面小一号。 */}
          <h1 className="font-display text-2xl text-text-primary">邀请码管理</h1>
        </div>
        <InkStroke className="w-32 opacity-60" />
        <p className="text-sm text-text-secondary mt-3">
          注册必须凭邀请码。这里的「已用尽」就是用户看到的那个失败原因。
        </p>
      </div>

      {msg && (
        <p className="text-sm mb-4 px-3 py-2 rounded-md break-all" style={{ color: 'var(--color-jade-deep)', background: 'var(--color-jade-tint)' }}>
          {msg}
        </p>
      )}
      {err && (
        <p className="text-sm mb-4 px-3 py-2 rounded-md" style={{ color: 'var(--color-danger)', background: 'var(--color-danger-tint)' }}>
          {err}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); reset(); closeUsage() }}
          aria-label="按状态筛选"
          className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
        >
          <option value="">全部状态</option>
          <option value="ACTIVE">可用</option>
          <option value="DISABLED">已停用</option>
          <option value="EXPIRED">已过期</option>
          <option value="EXHAUSTED">已用尽</option>
        </select>

        <button className="btn-ink text-xs" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? '取消' : '新建邀请码'}
        </button>

        <button className="btn-ink text-xs" onClick={reload}>
          刷新
        </button>

        <div className="flex items-center gap-2">
          <button
            className="btn-ink text-xs"
            onClick={() => void handleExport()}
            disabled={exporting || loading || (data?.total ?? 0) === 0}
          >
            {exporting ? '导出中…' : '导出 CSV'}
          </button>
          <span className="text-xs text-text-muted">
            导出当前筛选条件下的全部记录，不只本页；文件名带日期。
          </span>
        </div>
      </div>

      {showCreate && (
        <div className="panel-ink p-4 mb-5 max-w-md">
          <h2 className="font-display text-sm text-ochre mb-3">新建邀请码</h2>
          <div className="flex flex-col gap-3">
            <label className="text-xs text-text-secondary">
              类型
              <select
                value={newType}
                onChange={(e) => setNewType(e.target.value as 'PLAYER' | 'ADMIN')}
                className="mt-1 w-full bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
              >
                <option value="PLAYER">玩家（USER 角色）</option>
                <option value="ADMIN">管理员（ADMIN 角色）</option>
              </select>
            </label>
            <label className="text-xs text-text-secondary">
              可用次数（1-1000）
              <input
                value={newMaxUses}
                onChange={(e) => setNewMaxUses(e.target.value)}
                className="mt-1 w-full bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
              />
            </label>
            <label className="text-xs text-text-secondary">
              原因（必填，写进审计）
              <input
                value={newReason}
                onChange={(e) => setNewReason(e.target.value)}
                placeholder="例如：给新加入的成员发码"
                className="mt-1 w-full bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
              />
            </label>
            <button className="btn-ink text-xs self-start" onClick={handleCreate} disabled={creating}>
              {creating ? '创建中…' : '创建'}
            </button>
          </div>
        </div>
      )}

      {loading && <LoadingState />}

      {!loading && error && (
        <div className="panel-ink p-4 mb-4">
          <p className="text-sm text-cinnabar">
            {error.code === 42001
              ? '当前账号没有查看邀请码的权限（需要 ADMIN 或 OWNER）。'
              : error.code < 0
                ? '网络异常，请检查连接后重试。'
                : describeApiError(error.code, error.message)}
          </p>
          {error.code !== 42001 && (
            <button className="btn-ink-ghost text-xs mt-2" onClick={reload}>
              重试
            </button>
          )}
        </div>
      )}

      {!loading && !error && rows.length === 0 && <EmptyState title="没有符合条件的邀请码" />}

      {!loading && !error && rows.length > 0 && (
        <>
          <DataTable
            columns={[
              { key: 'codePrefix', header: '前缀', render: (row: InvitationRow) => row.codePrefix },
              { key: 'type', header: '类型', render: (row: InvitationRow) => (
                <span title={row.type}>{labelOf(INVITE_TYPE_LABELS, row.type)}</span>
              ) },
              {
                key: 'status',
                header: '状态',
                render: (row: InvitationRow) => (
                  <InvitationStatus status={row.status} />
                ),
              },
              {
                key: 'usage',
                header: '使用情况',
                render: (row: InvitationRow) => (
                  <span className={row.usedCount >= row.maxUses ? 'text-ochre' : ''}>
                    {row.usedCount} / {row.maxUses}
                  </span>
                ),
              },
              {
                key: 'expiresAt',
                header: '过期时间',
                render: (row: InvitationRow) => {
                  if (!row.expiresAt) return '不过期'
                  const t = row.expiresAt
                  // ISO 串取到分钟即可，完整值悬停可看
                  const short = t.includes('T') ? t.slice(0, 16).replace('T', ' ') : t
                  return <span title={t}>{short}</span>
                },
              },
              {
                key: 'createdBy',
                header: '创建人',
                // 创建人可能是 usr_<uuid> 这种长串，直接铺开会把整列撑宽、
                // 表格变得稀疏。截断显示，完整值放 title 里悬停可看。
                render: (row: InvitationRow) => {
                  const v = row.createdBy ?? ''
                  const short = v.length > 14 ? `${v.slice(0, 11)}…` : v
                  return (
                    <span title={v} className="font-mono text-xs">
                      {short}
                    </span>
                  )
                },
              },
              {
                key: 'actions',
                header: '操作',
                render: (row: InvitationRow) => (
                  <div className="flex items-center gap-3 whitespace-nowrap">
                    <button
                      className="text-xs underline hover:text-text-primary"
                      onClick={() => void openUsage(row)}
                    >
                      {usageFor?.id === row.id ? '收起记录' : '使用记录'}
                    </button>
                    <button
                      className="text-xs underline disabled:opacity-40"
                      disabled={row.status !== 'ACTIVE'}
                      onClick={() => void handleDisable(row)}
                    >
                      停用
                    </button>
                  </div>
                ),
              },
            ]}
            data={rows}
            rowKey={(row: InvitationRow) => row.id}
          />
          {usageFor && (
            <div className="panel-ink mt-3 p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-display text-sm text-ochre">使用记录 · {usageFor.codePrefix}…</h2>
                  <p className="mt-1 text-xs text-text-muted">
                    注册者只显示对外 ID；同一张码的注册记录按注册时间排列。
                  </p>
                </div>
                <button
                  className="text-xs underline text-text-secondary hover:text-text-primary"
                  onClick={closeUsage}
                >
                  收起
                </button>
              </div>

              {usageLoading && <p className="mt-3 text-xs text-text-muted">正在读取使用记录…</p>}
              {usageErr && <p className="mt-3 text-xs text-cinnabar">{usageErr}</p>}
              {!usageLoading && !usageErr && usageRows.length === 0 && (
                <p className="mt-3 text-sm text-text-muted">该邀请码尚无使用记录。</p>
              )}
              {usageRows.length > 0 && (
                <div className="mt-3">
                  <DataTable
                    columns={[
                      {
                        key: 'publicId',
                        header: '注册用户',
                        render: (item: InvitationUsageView) => (
                          <span className="font-mono text-xs">{item.publicId || '未记录'}</span>
                        ),
                      },
                      {
                        key: 'registeredAt',
                        header: '注册时间',
                        render: (item: InvitationUsageView) => <TimeDisplay iso={item.registeredAt} />,
                      },
                      {
                        key: 'status',
                        header: '账号状态',
                        render: (item: InvitationUsageView) => item.status ?? '—',
                      },
                    ]}
                    data={usageRows}
                    rowKey={(item: InvitationUsageView) => `${item.publicId}-${item.registeredAt}`}
                  />
                  {usageTotal > usageRows.length && (
                    <p className="mt-2 text-xs text-text-muted">
                      共 {usageTotal} 条，当前只显示前 {usageRows.length} 条。
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          <Pagination
            page={page}
            pageSize={pageSize}
            total={data?.total ?? 0}
            onChange={(next) => { closeUsage(); goTo(next) }}
          />
        </>
      )}
    </PageLayout>
  )
}