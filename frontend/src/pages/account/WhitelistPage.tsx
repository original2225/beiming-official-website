/**
 * 白名单申请页 — 选择服型、绑定游戏账号、提交申请
 *
 * 流程（花蝉 2026-11-27 定）：考核通过后才来这里申请邀请码。
 * 绑定的游戏身份在这一步落地，因为这一刻有人工审核，能真正核对归属；
 * 注册时填个昵称只证明「它存在」，不证明「是我的」。
 */

import { useEffect, useMemo, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { StatusBadge } from '../../components/data-display/StatusBadge'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { FormField } from '../../components/forms/FormField'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { useAuthStore } from '../../store/authStore'
import {
  createWhitelistApplication, getAdminWhitelistApplications, getMyWhitelistApplications,
} from '../../api/modules/account'
import type { WhitelistApplicationPage, WhitelistApplicationView } from '../../types/view-models'

/** 服型：决定考核内容与绑定是否强制。 */
type ServerType = 'SURVIVAL' | 'MODPACK'

/**
 * 平台下拉。顺序就是业务优先级（正版 > LittleSkin > 北冥皮肤站），
 * 后端 MinecraftIdentityResolver.Platform 的枚举顺序与此一致，改一处要改两处。
 */
const PLATFORMS = [
  { value: 'MOJANG', label: '正版（Microsoft）' },
  { value: 'LITTLESKIN', label: 'LittleSkin' },
  { value: 'BEIMING', label: '北冥皮肤站' },
] as const

const SERVER_TYPES: { value: ServerType; title: string; hint: string }[] = [
  {
    value: 'MODPACK',
    title: '整合包服',
    hint: '填完信息并通过服规考核后自动放行，无需管理员审核；游戏账号建议填',
  },
  {
    value: 'SURVIVAL',
    title: '原版生电服',
    hint: '需通过生电服服规考核，再由管理员人工审核；游戏账号必填',
  },
]

/**
 * 管理员列表中的一行：申请人 + 提交时间 +（已通过段）审批人与审批时间。
 * 字段来自 `/whitelist/admin/applications`，不给就退回短 ID，不编造名字。
 */
function AdminApplicationRow({ application, showReviewer }: {
  application: WhitelistApplicationView
  showReviewer?: boolean
}) {
  const approvedAt = application.approvedAt ?? application.reviewedAt ?? null
  return (
    <div className="panel-ink p-3 mb-2 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm text-text-primary">
          {application.displayNameSnapshot || `申请 #${application.applicationId?.slice(0, 8)}`}
          {application.minecraftBindingSnapshot?.minecraftId
            ? ` · ${application.minecraftBindingSnapshot.minecraftId}`
            : ''}
        </p>
        <p className="text-xs text-text-muted">
          提交 <TimeDisplay iso={application.submittedAt ?? application.createdAt} />
          {showReviewer && application.reviewerDisplayNameSnapshot
            ? ` · 审批人 ${application.reviewerDisplayNameSnapshot}`
            : ''}
          {showReviewer && approvedAt ? <> · <TimeDisplay iso={approvedAt} /></> : null}
        </p>
      </div>
      <StatusBadge status={application.status ?? 'DRAFT'} />
    </div>
  )
}

export function WhitelistPage() {
  // user 要放在最前面：下面的管理员数据 useEffect 依赖它（原先在 130 行后才取，会报 TDZ）。
  const { user } = useAuthStore()
  const { data: applications, loading: listLoading, run } = useRequest<WhitelistApplicationPage>()
  const { data: pendingApps, loading: pendingLoading, run: runPending } = useRequest<WhitelistApplicationPage>()
  const { data: approvedApps, loading: approvedLoading, run: runApproved } = useRequest<WhitelistApplicationPage>()
  const [serverType, setServerType] = useState<ServerType>('MODPACK')
  const [platform, setPlatform] = useState<string>('MOJANG')
  const [mcName, setMcName] = useState('')
  const [qqNick, setQqNick] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [msg, setMsg] = useState('')

  useEffect(() => { run(() => getMyWhitelistApplications()) }, [run])

  // 管理员视图：待审（三个在审状态）与已通过两段，各自走一次真接口。
  useEffect(() => {
    if (!user || (user.role !== 'OWNER' && user.role !== 'ADMIN' && user.role !== 'HELPER')) return
    runPending(async () => {
      const pages = await Promise.all(
        ['PENDING_REVIEW', 'UNDER_REVIEW', 'SUPPLEMENT_SUBMITTED'].map(
          (status) => getAdminWhitelistApplications({ status, pageSize: 20 }),
        ),
      )
      return { ...(pages[0] as WhitelistApplicationPage), items: pages.flatMap((p) => p?.items ?? []) }
    })
    runApproved(() => getAdminWhitelistApplications({ status: 'APPROVED', pageSize: 20 }))
  }, [user, runPending, runApproved])

  const isSurvival = serverType === 'SURVIVAL'
  // 生电服必须填游戏昵称；整合包可以不填
  const nameMissing = isSurvival && !mcName.trim()

  const handleCreate = async () => {
    if (nameMissing) { setMsg('生电服需要填写游戏昵称'); return }
    setSubmitting(true)
    try {
      const created = await createWhitelistApplication({
        serverType,
        minecraftPlatform: platform,
        minecraftName: mcName.trim() || undefined,
        qqGroupNickname: qqNick.trim() || undefined,
      }) as { status?: string } | undefined
      // B 方案：管理员邀请码 + 考核通过会当场给白名单，不再是「提交后等人审」。
      // 这里必须按返回状态说清楚，否则用户会以为还要排队等。
      setMsg(created?.status === 'APPROVED'
        ? '考核已通过，白名单已发放，可以直接进服了'
        : '申请已提交，等待管理员审核')
      run(() => getMyWhitelistApplications())
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '提交失败')
    }
    setSubmitting(false)
  }

  const hint = useMemo(() => SERVER_TYPES.find((t) => t.value === serverType)?.hint ?? '', [serverType])

  // 服主 / 超管 / 管理员都不该看到「新建申请」：
  // OWNER 是花蝉本人，ADMIN 是服主直接指派的超管（免审核），
  // HELPER 是负责审核别人的管理员 —— 三类账号本来就是放行的（2026-12-01 花蝉定的规格）。
  const isStaff = user?.role === 'OWNER' || user?.role === 'ADMIN' || user?.role === 'HELPER'

  return (
    <PageLayout variant="account">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="白" />
          <h1 className="font-display text-2xl text-indigo">{isStaff ? '白名单' : '白名单申请'}</h1>
        </div>
        <InkStroke />
      </div>

      {isStaff ? (
        <>
          <p className="panel-ink mb-6 px-4 py-3 text-xs text-text-secondary">
            管理员账号本身就在白名单里，不需要申请。给玩家录入白名单请走「后台 → 白名单录入」。
          </p>

          <section className="mb-6">
            <h2 className="mb-2 font-display text-sm text-ochre">
              待审核的申请{pendingApps?.items?.length ? `（${pendingApps.items.length}）` : ''}
            </h2>
            {pendingLoading && <LoadingState />}
            {!pendingLoading && !pendingApps?.items?.length && <EmptyState text="没有待审核的申请" />}
            {pendingApps?.items?.map((a) => (
              <AdminApplicationRow key={a.applicationId} application={a} />
            ))}
          </section>

          <section>
            <h2 className="mb-2 font-display text-sm text-ochre">
              已通过的申请{approvedApps?.items?.length ? `（${approvedApps.items.length}）` : ''}
            </h2>
            {approvedLoading && <LoadingState />}
            {!approvedLoading && !approvedApps?.items?.length && <EmptyState text="还没有通过的申请" />}
            {approvedApps?.items?.map((a) => (
              <AdminApplicationRow key={a.applicationId} application={a} showReviewer />
            ))}
          </section>
        </>
      ) : (
      <div className="panel-ink p-4 mb-6 space-y-4">
        <h2 className="font-display text-sm text-ochre">新建申请</h2>

        <FormField label="我要进">
          <div className="flex gap-2">
            {SERVER_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setServerType(t.value)}
                className={`btn-ink text-xs ${serverType === t.value ? '' : 'opacity-50'}`}
              >
                {t.title}
              </button>
            ))}
          </div>
          <p className="text-xs text-text-muted mt-1">{hint}</p>
        </FormField>

        <div className="flex items-end gap-3">
          <FormField label="登录平台">
            <select
              value={platform}
              onChange={(e) => setPlatform(e.target.value)}
              className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
            >
              {PLATFORMS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
          </FormField>
          <FormField label={isSurvival ? '游戏昵称（必填）' : '游戏昵称（建议填）'}>
            <input
              type="text"
              value={mcName}
              onChange={(e) => setMcName(e.target.value)}
              placeholder="3-16 位字母数字下划线"
              className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo w-56"
            />
          </FormField>
          <FormField label="QQ 群昵称">
            <input
              type="text"
              value={qqNick}
              onChange={(e) => setQqNick(e.target.value)}
              placeholder="方便管理员核对"
              className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo w-40"
            />
          </FormField>
        </div>

        {/* 提交按钮原先是塞在三个字段同一行末尾的，跟输入框挤在一起（花蝉 2026-12-01 说「很不和谐」）。
            挪到独立一行右对齐，用和站内其他操作一致的赭石药丸。 */}
        <div className="flex justify-end">
          <button
            onClick={handleCreate}
            disabled={submitting}
            className="rounded-full bg-ochre/12 px-5 py-1.5 text-xs font-medium text-ochre
              transition-colors hover:bg-ochre/20 disabled:opacity-50"
          >
            {submitting ? '提交中…' : '提交申请'}
          </button>
        </div>

        {msg && <p className="text-xs text-jade">{msg}</p>}
      </div>
      )}

      {!isStaff && listLoading && <LoadingState />}
      {!isStaff && !listLoading && !applications?.items?.length && <EmptyState text="暂无申请记录" />}
      {!isStaff && applications?.items?.map((a: WhitelistApplicationView) => (
        <div key={a.applicationId} className="panel-ink p-3 mb-2 flex items-center justify-between">
          <div>
            <p className="text-sm text-text-primary">申请 #{a.applicationId?.slice(0, 8)}</p>
            <p className="text-xs text-text-muted"><TimeDisplay iso={a.createdAt} /></p>
          </div>
          <StatusBadge status={a.status ?? 'DRAFT'} />
        </div>
      ))}
    </PageLayout>
  )
}