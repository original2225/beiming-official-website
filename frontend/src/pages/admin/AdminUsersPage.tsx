/**
 * 用户管理 — 后台用户列表 + 角色修改 + 账号状态（禁用/解禁）。
 *
 * 两个写动作的权限口径不同，别混：
 * - 改角色 `PUT /auth/admin/users/{id}/roles` 是 **requireOwner**，只有服主看得到下拉；
 * - 改状态 `PATCH /auth/admin/users/{id}` 是 **requireAdmin**，管理员起；
 *   但非服主不能动服主账号，且唯一服主不能被禁用（后端 42100 / 42101）。
 *
 * 两个写动作都要 `reason`（免费文本，进审计），所以页面顶部固定一个理由输入框，
 * 不弹原生 prompt —— 原生弹窗在自动化里会把 CDP 卡死（2026-12-01 踩过）。
 */

import { useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { SearchFilter } from '../../components/forms/SearchFilter'
import { DataTable } from '../../components/data-display/DataTable'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { useAuthStore } from '../../store/authStore'
import { OPS_CAPABILITIES } from '../../constants/permissions'
import { getAdminUsers, updateAdminUser, updateUserRoles } from '../../api/modules/admin'
import type { AdminUserPage, AdminUserView } from '../../types/view-models'
import type { Role } from '../../types/common'

/** 四档角色的中文口径（花蝉 2026-12-01 定的）：服主 / 超级管理员 / 管理员 / 玩家 */
const ROLE_LABEL: Record<Role, string> = {
  OWNER: '服主',
  ADMIN: '超级管理员',
  HELPER: '管理员',
  USER: '玩家',
}

const STATUS_LABEL: Record<string, string> = {
  PENDING_PROFILE: '待完善资料',
  ACTIVE: '正常',
  DISABLED: '已禁用',
  BANNED: '已封禁',
  DELETED: '已注销',
}

export function AdminUsersPage() {
  const { page, pageSize, goTo } = usePagination()
  const { data, loading, error, run } = useRequest<AdminUserPage>()
  const [query, setQuery] = useState('')
  const { user } = useAuthStore()
  const [saving, setSaving] = useState<string | null>(null)
  const [msg, setMsg] = useState('')
  const [reason, setReason] = useState('')

  const isOwner = user?.role === 'OWNER'
  const canManage = isOwner || user?.role === 'ADMIN'

  const params = () => ({ page, pageSize, ...(query ? { keyword: query } : {}) })
  const reload = () => run(() => getAdminUsers(params()))

  const requireReason = (): boolean => {
    if (reason.trim()) return true
    setMsg('先在顶部填写操作理由，审计要用。')
    return false
  }

  // 改角色走 PUT roles（requireOwner）；状态走 PATCH 用户（requireAdmin）。
  const changeRole = async (u: AdminUserView, role: Role) => {
    if (!requireReason()) return
    setSaving(u.id)
    setMsg('')
    try {
      await updateUserRoles(u.id, {
        roles: [role],
        // 设成服主（交接服主）时必须同时带上全部运维能力点，否则新服主操作面是空的。
        permissions: role === 'OWNER' ? OPS_CAPABILITIES : [],
        reason: reason.trim(),
      })
      setMsg(`已把「${u.username}」设为${ROLE_LABEL[role]}`)
      reload()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '改角色失败')
    } finally {
      setSaving(null)
    }
  }

  const changeStatus = async (u: AdminUserView, status: 'ACTIVE' | 'DISABLED') => {
    if (!requireReason()) return
    setSaving(u.id)
    setMsg('')
    try {
      await updateAdminUser(u.id, { status, reason: reason.trim() })
      setMsg(`已把「${u.username}」设为${STATUS_LABEL[status]}`)
      reload()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '改状态失败')
    } finally {
      setSaving(null)
    }
  }

  useEffect(() => { run(() => getAdminUsers({ page, pageSize, ...(query ? { keyword: query } : {}) })) }, [run, page, pageSize, query])

  return (
    <PageLayout variant="admin">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="用" />
          <h1 className="font-display text-2xl text-indigo">用户管理</h1>
        </div>
        <InkStroke />
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="min-w-[14rem] flex-1">
          <SearchFilter onSearch={setQuery} placeholder="搜索用户名..." />
        </div>
        {canManage && (
          <label className="flex items-center gap-2 text-xs text-text-muted">
            操作理由
            <input
              className="w-56 border border-rim bg-transparent px-2 py-1.5 text-xs text-text-primary outline-none"
              placeholder="必填，进审计记录"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </label>
        )}
      </div>

      {msg && <p className="mb-3 text-xs text-text-secondary">{msg}</p>}

      {loading && <LoadingState />}
      {!loading && error && (
        <ErrorState message="用户列表取不到，请稍后再试。" onRetry={reload} />
      )}
      {!loading && !error && !data?.items?.length && <EmptyState text="暂无用户" />}

      {!loading && !error && data?.items && data.items.length > 0 && (
        <DataTable
          columns={[
            { key: 'username', header: '用户名', render: (u: AdminUserView) => <span className="font-display text-sm">{u.username}</span> },
            {
              // 花蝉 2026-12-05：这一列给人看的是对外账号 ID（丙午-0007 这种干支号），
              // 不是内部 usr_ uuid —— 内部主键不该出现在管理界面上。
              key: 'publicId',
              header: '账号 ID',
              render: (u: AdminUserView) => (
                <span className="font-mono text-xs text-text-secondary">{u.publicId || '—'}</span>
              ),
            },
            {
              key: 'role',
              header: '角色',
              render: (u: AdminUserView) => {
                // 后端 userSummary 返的是 roles 数组，取第一个当主角色。
                const primary = u.roles?.[0]
                const label = primary ? ROLE_LABEL[primary] : '—'
                if (!isOwner || primary === 'OWNER') {
                  return <span className="text-sm text-text-primary">{label}</span>
                }
                return (
                  <select
                    value={primary ?? 'USER'}
                    disabled={saving === u.id}
                    onChange={(e) => changeRole(u, e.target.value as Role)}
                    aria-label={`修改 ${u.username} 的角色`}
                    className="rounded-md border border-ink/20 bg-transparent px-2 py-1 text-xs text-text-primary
                      outline-none focus:border-indigo disabled:opacity-50"
                  >
                    <option value="USER">玩家</option>
                    <option value="HELPER">管理员</option>
                    <option value="ADMIN">超级管理员</option>
                    <option value="OWNER">服主</option>
                  </select>
                )
              },
            },
            {
              key: 'status',
              header: '状态',
              render: (u: AdminUserView) => {
                // view-models 里的 `Status` 是**内容**状态枚举（DRAFT/PUBLISHED/...），
                // 不是账号状态（ACTIVE/DISABLED/BANNED）；类型声明写错了一格，这里按字符串读。
                const status = (u.status ?? '') as string
                const tone = status === 'ACTIVE' ? 'text-emerald-400'
                  : status === 'DISABLED' || status === 'BANNED' ? 'text-red-400'
                    : 'text-text-muted'
                const canToggle = canManage && u.roles?.[0] !== 'OWNER'
                return (
                  <div className="flex items-center gap-2">
                    <span className={`text-xs ${tone}`}>{STATUS_LABEL[status] ?? (status || '—')}</span>
                    {canToggle && (status === 'ACTIVE' || status === 'DISABLED') && (
                      <button
                        className="border border-rim px-2 py-0.5 text-caption text-text-muted hover:border-ochre hover:text-ochre disabled:opacity-40"
                        disabled={saving === u.id}
                        onClick={() => changeStatus(u, status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE')}
                      >
                        {status === 'ACTIVE' ? '禁用' : '解禁'}
                      </button>
                    )}
                  </div>
                )
              },
            },
            { key: 'createdAt', header: '注册时间', render: (u: AdminUserView) => <span className="text-xs text-text-muted">{u.createdAt ?? '—'}</span> },
          ]}
          data={data.items}
          rowKey={(u) => u.id}
        />
      )}

      {!loading && !error && data && data.total > pageSize && (
        <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />
      )}
    </PageLayout>
  )
}
