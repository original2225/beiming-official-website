/**
 * 用户管理 — 后台用户列表 + 角色修改
 */

import { useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { SearchFilter } from '../../components/forms/SearchFilter'
import { DataTable } from '../../components/data-display/DataTable'
import { Pagination } from '../../components/data-display/Pagination'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { usePagination } from '../../hooks/usePagination'
import { useAuthStore } from '../../store/authStore'
import { getAdminUsers, updateUserRoles } from '../../api/modules/admin'
import type { AdminUserPage, AdminUserView } from '../../types/view-models'
import type { Role } from '../../types/common'

/** 四档角色的中文口径（花蝉 2026-12-01 定的）：服主 / 超级管理员 / 管理员 / 玩家 */
const ROLE_LABEL: Record<Role, string> = {
  OWNER: '服主',
  ADMIN: '超级管理员',
  HELPER: '管理员',
  USER: '玩家',
}

export function AdminUsersPage() {
  const { page, pageSize, goTo } = usePagination()
  const { data, loading, run } = useRequest<AdminUserPage>()
  const [query, setQuery] = useState('')
  const { user } = useAuthStore()
  const [saving, setSaving] = useState<string | null>(null)
  const [msg, setMsg] = useState('')

  const isOwner = user?.role === 'OWNER'
  // 后端 @RequestParam 叫 keyword，原先传的是 query —— 搜索一直静默不生效。
  const params = () => ({ page, pageSize, ...(query ? { keyword: query } : {}) })
  const reload = () => run(() => getAdminUsers(params()))

  // 只有服主能改角色。后端 PUT /auth/admin/users/{id}/roles 里就是 requireOwner，
  // 这里同步把入口藏起来，别让超管/管理员看见一个点了必然 403 的控件。
  // 不用 window.prompt 收理由：原生弹窗在自动化里会卡死 CDP，固定文案足够满足后端的必填校验。
  const changeRole = async (u: AdminUserView, role: Role) => {
    setSaving(u.id)
    setMsg('')
    try {
      await updateUserRoles(u.id, {
        roles: [role],
        permissions: [],
        reason: '服主在成员管理页指派',
      })
      setMsg(`已把「${u.username}」设为${ROLE_LABEL[role]}`)
      reload()
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '改角色失败')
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
      <div className="mb-4">
        <SearchFilter onSearch={setQuery} placeholder="搜索用户名..." />
      </div>
      {msg && <p className="mb-3 text-xs text-text-secondary">{msg}</p>}
      {loading && <LoadingState />}
      {!loading && !data?.items?.length && <EmptyState text="暂无用户" />}
      {data?.items && (
        <DataTable
          columns={[
            { key: 'username', header: '用户名', render: (u: AdminUserView) => <span className="font-display text-sm">{u.username}</span> },
            {
              key: 'role',
              header: '角色',
              render: (u: AdminUserView) => {
                // 这里原先渲染的是 u.status（用户状态），角色列显示成"活跃/禁用"，
                // 完全是另一个字段（2026-12-01 做超管指派时发现）。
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
                  </select>
                )
              },
            },
            { key: 'createdAt', header: '注册时间', render: (u: AdminUserView) => <span className="text-xs text-text-muted">{u.createdAt ?? '—'}</span> },
          ]}
          data={data.items}
          rowKey={(u) => u.id}
        />
      )}
      {data && data.total > pageSize && <Pagination page={page} pageSize={pageSize} total={data.total} onChange={goTo} />}
    </PageLayout>
  )
}
