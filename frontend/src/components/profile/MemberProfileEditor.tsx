/**
 * 成员档案编辑器（2026-12-12）
 *
 * 公开成员详情页右侧的管理抽屉：管理员/拥有者在这里改资料、里程碑、作品快照，
 * 不用跳到另一张后台页。四个页签共用顶部一条「操作理由」——后端的写接口全部要求
 * reason 进审计，所以把它提到顶上，避免每个表单各写一遍。
 *
 * 里程碑和作品是整组替换（PUT .../milestones、.../work-snapshots），所以保存时
 * 提交的是当前编辑器的完整数组，不是增量。
 */
import { useCallback, useEffect, useState } from 'react'
import { SideDrawer } from '../common/SideDrawer'
import {
  archiveMemberGroup,
  createMemberGroup,
  getAdminMember,
  getAdminMemberGroups,
  getMemberAuditLogs,
  replaceMemberMilestones,
  replaceMemberWorks,
  updateAdminMember,
  updateAdminMemberStatus,
  updateMemberGroup,
  type MemberGroupView,
  type MemberMilestoneInput,
  type MemberWorkInput,
} from '../../api/modules/profileAdmin'

type Tab = 'profile' | 'milestones' | 'works' | 'logs'

/** 值仍然是后端的英文枚举，界面上只显示中文，别让管理员对着 ACTIVE 猜意思 */
const MILESTONE_TYPES: Array<{ value: string; label: string }> = [
  { value: 'JOINED', label: '加入' },
  { value: 'PROJECT', label: '工程' },
  { value: 'EVENT', label: '活动' },
  { value: 'AWARD', label: '获奖' },
  { value: 'MANAGEMENT', label: '管理' },
  { value: 'OTHER', label: '其他' },
]
const WORK_TYPES: Array<{ value: string; label: string }> = [
  { value: 'BUILD', label: '建筑' },
  { value: 'REDSTONE', label: '红石' },
  { value: 'FARM', label: '农场' },
  { value: 'ARTICLE', label: '文章' },
  { value: 'IMAGE', label: '图片' },
  { value: 'VIDEO', label: '视频' },
  { value: 'OTHER', label: '其他' },
]
const DIRECTIONS: Array<{ value: string; label: string }> = [
  { value: 'REDSTONE', label: '红石' },
  { value: 'BUILDING', label: '建筑' },
  { value: 'LATE_GAME', label: '后期' },
  { value: 'GENERAL', label: '综合' },
  { value: 'TRAINEE', label: '见习' },
]
const STATUSES: Array<{ value: string; label: string }> = [
  { value: 'PENDING_ACTIVATION', label: '待激活' },
  { value: 'ACTIVE', label: '正常' },
  { value: 'INACTIVE', label: '不活跃' },
  { value: 'SUSPENDED', label: '暂停' },
  { value: 'REMOVED', label: '已移除' },
  { value: 'ARCHIVED', label: '已归档' },
]
const VISIBILITIES: Array<{ value: string; label: string }> = [
  { value: 'PUBLIC', label: '公开' },
  { value: 'PRIVATE', label: '不公开' },
]

/** 操作理由的常用选项；选「其他」才让手填 */
const REASON_PRESETS = [
  '资料更正',
  '补齐里程碑',
  '补齐作品',
  '调整组别',
  '变更可见性',
  '状态变更',
  '其他',
]

interface Props {
  memberId: string
  onClose: () => void
  onSaved: () => void
}

interface ProfileForm {
  displayNameSnapshot: string
  bio: string
  groupId: string
  visibility: string
  status: string
  adminNote: string
  reviewDirection: string
  modpackTags: string
}

function errorMessage(error: unknown): string {
  if (error && typeof error === 'object' && 'message' in error) {
    return String((error as { message?: unknown }).message ?? '保存失败')
  }
  return '保存失败'
}

export function MemberProfileEditor({ memberId, onClose, onSaved }: Props) {
  const [tab, setTab] = useState<Tab>('profile')
  const [reason, setReason] = useState(REASON_PRESETS[0])
  const [customReason, setCustomReason] = useState(false)
  const [profile, setProfile] = useState<ProfileForm | null>(null)
  const [groups, setGroups] = useState<MemberGroupView[]>([])
  const [showGroupAdmin, setShowGroupAdmin] = useState(false)
  const [groupEdit, setGroupEdit] = useState<Record<string, string>>({})
  const [newGroupName, setNewGroupName] = useState('')
  const [groupBusy, setGroupBusy] = useState(false)
  const [milestones, setMilestones] = useState<MemberMilestoneInput[]>([])
  const [works, setWorks] = useState<MemberWorkInput[]>([])
  const [logs, setLogs] = useState<Record<string, unknown>[]>([])
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [detail, groupList] = await Promise.all([getAdminMember(memberId), getAdminMemberGroups()])
      const data = (detail as { data?: Record<string, unknown> }).data ?? {}
      setProfile({
        displayNameSnapshot: String(data.displayNameSnapshot ?? ''),
        bio: String(data.bio ?? ''),
        groupId: String((data.group as { id?: string } | null)?.id ?? ''),
        visibility: String(data.visibility ?? 'PUBLIC'),
        status: String(data.status ?? 'ACTIVE'),
        adminNote: String(data.adminNote ?? ''),
        reviewDirection: String(data.reviewDirection ?? ''),
        modpackTags: Array.isArray(data.modpackTags) ? (data.modpackTags as string[]).join('、') : '',
      })
      const milestoneList = (data.milestones as Record<string, unknown>[] | undefined) ?? []
      setMilestones(
        milestoneList.map((item, index) => ({
          id: String(item.id ?? ''),
          type: String(item.type ?? 'OTHER'),
          title: String(item.title ?? ''),
          description: String(item.description ?? ''),
          happenedAt: String(item.happenedAt ?? ''),
          publicVisible: item.publicVisible !== false,
          sortOrder: Number(item.sortOrder ?? index),
        })),
      )
      const workList = (data.workSnapshots as Record<string, unknown>[] | undefined) ?? []
      setWorks(
        workList.map((item, index) => ({
          id: String(item.id ?? ''),
          type: String(item.type ?? 'OTHER'),
          title: String(item.title ?? ''),
          summary: String(item.summary ?? ''),
          coverUrl: String(item.coverUrl ?? ''),
          sourceModule: String(item.sourceModule ?? ''),
          sourceId: String(item.sourceId ?? ''),
          publicVisible: item.publicVisible !== false,
          sortOrder: Number(item.sortOrder ?? index),
        })),
      )
      setGroups((groupList as { items?: MemberGroupView[] }).items ?? [])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setLoading(false)
    }
  }, [memberId])

  useEffect(() => {
    void load()
  }, [load])

  useEffect(() => {
    if (tab !== 'logs') return
    void getMemberAuditLogs(memberId)
      .then((res) => {
        const data = (res as { data?: unknown }).data
        const items = Array.isArray(data) ? data : ((data as { items?: unknown[] })?.items ?? [])
        setLogs(items as Record<string, unknown>[])
      })
      .catch((err) => setError(errorMessage(err)))
  }, [tab, memberId])

  const requireReason = (): string | null => {
    const trimmed = reason.trim()
    if (!trimmed) {
      setError('每个写操作都要填「操作理由」，它会进审计记录。')
      return null
    }
    return trimmed
  }

  const saveProfile = async () => {
    if (!profile) return
    const trimmed = requireReason()
    if (!trimmed) return
    setSaving(true)
    setError(null)
    try {
      await updateAdminMember(memberId, {
        displayNameSnapshot: profile.displayNameSnapshot,
        bio: profile.bio,
        groupId: profile.groupId || null,
        visibility: profile.visibility,
        adminNote: profile.adminNote,
        reviewDirection: profile.reviewDirection || null,
        modpackTags: profile.modpackTags
          .split(/[、,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean),
        reason: trimmed,
      })
      setNotice('资料已保存')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const saveStatus = async () => {
    if (!profile) return
    const trimmed = requireReason()
    if (!trimmed) return
    setSaving(true)
    setError(null)
    try {
      await updateAdminMemberStatus(memberId, { status: profile.status, reason: trimmed })
      setNotice('状态已更新')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const saveMilestones = async () => {
    const trimmed = requireReason()
    if (!trimmed) return
    // 后端 requiredInstant 走 Instant.parse，只认完整 ISO；日期框给的是 yyyy-MM-dd，空值也不能传 null
    if (milestones.some((item) => !item.happenedAt)) {
      setError('每条里程碑都要选日期')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await replaceMemberMilestones(
        memberId,
        milestones.map((item, index) => ({
          ...item,
          sortOrder: index,
          happenedAt: `${(item.happenedAt ?? '').slice(0, 10)}T00:00:00Z`,
        })),
        trimmed,
      )
      setNotice('里程碑已保存')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  const refreshGroups = useCallback(async () => {
    try {
      const payload = (await getAdminMemberGroups()) as { items?: MemberGroupView[] }
      setGroups(payload.items ?? [])
    } catch {
      /* 组列表拉不到不影响主表单 */
    }
  }, [])

  const runGroupAction = async (action: () => Promise<unknown>) => {
    const trimmed = requireReason()
    if (!trimmed) return
    setGroupBusy(true)
    setError(null)
    try {
      await action()
      await refreshGroups()
      setNotice('组别已更新')
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setGroupBusy(false)
    }
  }

  const handleCreateGroup = () => {
    const name = newGroupName.trim()
    if (!name) return
    void runGroupAction(async () => {
      await createMemberGroup({ name, reason: requireReason() })
      setNewGroupName('')
    })
  }

  const handleRenameGroup = (group: MemberGroupView) => {
    const name = (groupEdit[group.id] ?? group.name).trim()
    if (!name || name === group.name) return
    void runGroupAction(() => updateMemberGroup(group.id, { name, reason: requireReason() }))
  }

  const handleArchiveGroup = (group: MemberGroupView) => {
    void runGroupAction(() => archiveMemberGroup(group.id, { reason: requireReason() }))
  }

  const saveWorks = async () => {
    const trimmed = requireReason()
    if (!trimmed) return
    setSaving(true)
    setError(null)
    try {
      await replaceMemberWorks(
        memberId,
        works.map((item, index) => ({ ...item, sortOrder: index })),
        trimmed,
      )
      setNotice('作品快照已保存')
      onSaved()
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <SideDrawer
      title="编辑成员档案"
      description="所有写操作都会写进审计记录。"
      onClose={onClose}
    >

        <div className="mb-3">
          <span className="text-[11px] tracking-[0.14em] text-text-muted">操作理由（必填）</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {REASON_PRESETS.map((preset) => {
              const active = preset === '其他' ? customReason : !customReason && reason === preset
              return (
                <button
                  key={preset}
                  type="button"
                  className={`rounded-sm border px-2.5 py-1 text-[12px] transition-colors ${
                    active
                      ? 'border-indigo bg-indigo/10 text-indigo'
                      : 'border-rim text-text-secondary hover:border-indigo hover:text-indigo'
                  }`}
                  onClick={() => {
                    if (preset === '其他') {
                      setCustomReason(true)
                      setReason('')
                    } else {
                      setCustomReason(false)
                      setReason(preset)
                    }
                  }}
                >
                  {preset}
                </button>
              )
            })}
          </div>
          {customReason && (
            <input
              className="mt-2 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder="写下这次改动的具体原因"
              autoFocus
            />
          )}
        </div>

        <nav className="flex gap-1 border-b border-rim mb-4">
          {([
            ['profile', '资料'],
            ['milestones', '里程碑'],
            ['works', '作品'],
            ['logs', '记录'],
          ] as [Tab, string][]).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`px-3 py-1.5 text-[13px] border-b-2 -mb-px ${
                tab === key ? 'border-indigo text-indigo' : 'border-transparent text-text-secondary'
              }`}
              onClick={() => setTab(key)}
            >
              {label}
            </button>
          ))}
        </nav>

        {loading && <p className="text-[12.5px] text-text-muted">读取中…</p>}
        {error && <p className="mb-3 text-[12.5px] text-cinnabar">{error}</p>}
        {notice && <p className="mb-3 text-[12.5px] text-indigo">{notice}</p>}

        {!loading && profile && tab === 'profile' && (
          <div className="space-y-3">
            <label className="block">
              <span className="text-[11px] text-text-muted">显示名</span>
              <input
                className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                value={profile.displayNameSnapshot}
                onChange={(event) => setProfile({ ...profile, displayNameSnapshot: event.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-text-muted">简介</span>
              <textarea
                className="mt-1 w-full h-24 rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                value={profile.bio}
                onChange={(event) => setProfile({ ...profile, bio: event.target.value })}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] text-text-muted">组别</span>
                <div className="mt-1 flex gap-2">
                  <select
                    className="flex-1 rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                    value={profile.groupId}
                    onChange={(event) => setProfile({ ...profile, groupId: event.target.value })}
                  >
                    <option value="">未分组</option>
                    {groups
                      .filter((group) => !group.archived)
                      .map((group) => (
                        <option key={group.id} value={group.id}>
                          {group.name}
                        </option>
                      ))}
                  </select>
                  <button
                    type="button"
                    className="shrink-0 rounded-sm border border-rim px-2 text-[12px] text-text-secondary hover:border-indigo hover:text-indigo"
                    onClick={() => setShowGroupAdmin((value) => !value)}
                  >
                    管理
                  </button>
                </div>
              </label>

              {showGroupAdmin && (
                <div className="mb-3 rounded-sm border border-rim p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] tracking-[0.14em] text-text-muted">组别管理</span>
                    <button
                      type="button"
                      className="text-[12px] text-text-muted hover:text-indigo"
                      onClick={() => setShowGroupAdmin(false)}
                    >
                      收起
                    </button>
                  </div>
                  {groups.length === 0 && (
                    <p className="text-[12px] text-text-muted">还没有组别，先在下面新建一个。</p>
                  )}
                  {groups.map((group) => (
                    <div key={group.id} className="flex items-center gap-2">
                      <input
                        className="flex-1 rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px] disabled:opacity-50"
                        value={groupEdit[group.id] ?? group.name}
                        disabled={groupBusy || group.archived}
                        onChange={(event) =>
                          setGroupEdit({ ...groupEdit, [group.id]: event.target.value })
                        }
                      />
                      <span className="w-12 shrink-0 text-right text-[11.5px] text-text-muted">
                        {group.archived ? '已归档' : `${group.memberCount ?? 0} 人`}
                      </span>
                      <button
                        type="button"
                        className="text-[12px] text-indigo disabled:opacity-40"
                        disabled={groupBusy || group.archived}
                        onClick={() => handleRenameGroup(group)}
                      >
                        保存
                      </button>
                      <button
                        type="button"
                        className="text-[12px] text-cinnabar disabled:opacity-40"
                        disabled={groupBusy || group.archived}
                        onClick={() => handleArchiveGroup(group)}
                      >
                        归档
                      </button>
                    </div>
                  ))}
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      className="flex-1 rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                      placeholder="新组名"
                      value={newGroupName}
                      onChange={(event) => setNewGroupName(event.target.value)}
                    />
                    <button
                      type="button"
                      className="text-[12px] text-indigo disabled:opacity-40"
                      disabled={groupBusy || !newGroupName.trim()}
                      onClick={handleCreateGroup}
                    >
                      新建
                    </button>
                  </div>
                  <p className="text-[11px] text-text-muted">
                    新建、改名、归档都用上面那条「操作理由」。
                  </p>
                </div>
              )}
              <label className="block">
                <span className="text-[11px] text-text-muted">可见性</span>
                <select
                  className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                  value={profile.visibility}
                  onChange={(event) => setProfile({ ...profile, visibility: event.target.value })}
                >
                  {VISIBILITIES.map((item) => (
                    <option key={item.value} value={item.value} title={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] text-text-muted">状态</span>
                <select
                  className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                  value={profile.status}
                  onChange={(event) => setProfile({ ...profile, status: event.target.value })}
                >
                  {STATUSES.map((item) => (
                    <option key={item.value} value={item.value} title={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-[11px] text-text-muted">报考方向</span>
                <select
                  className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                  value={profile.reviewDirection}
                  onChange={(event) => setProfile({ ...profile, reviewDirection: event.target.value })}
                >
                  <option value="">未填写</option>
                  {DIRECTIONS.map((item) => (
                    <option key={item.value} value={item.value} title={item.value}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="block">
              <span className="text-[11px] text-text-muted">整合包服标签（用、分开，最多 3 个）</span>
              <input
                className="mt-1 w-full rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                value={profile.modpackTags}
                onChange={(event) => setProfile({ ...profile, modpackTags: event.target.value })}
              />
            </label>
            <label className="block">
              <span className="text-[11px] text-text-muted">内部备注（不对外）</span>
              <textarea
                className="mt-1 w-full h-16 rounded-sm border border-rim bg-transparent px-2 py-1.5 text-[13px]"
                value={profile.adminNote}
                onChange={(event) => setProfile({ ...profile, adminNote: event.target.value })}
              />
            </label>
            <div className="flex gap-2 pt-1">
              <button type="button" className="btn-ink text-sm" disabled={saving} onClick={() => void saveProfile()}>
                保存资料
              </button>
              <button type="button" className="btn-ink-ghost text-sm" disabled={saving} onClick={() => void saveStatus()}>
                只改状态
              </button>
            </div>
          </div>
        )}

        {!loading && tab === 'milestones' && (
          <div className="space-y-3">
            {milestones.length === 0 && <p className="text-[12.5px] text-text-muted">还没有里程碑，点下面新增一条。</p>}
            {milestones.map((item, index) => (
              <div key={index} className="rounded-sm border border-rim p-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded-sm border border-rim bg-transparent px-2 py-1 text-[13px]"
                    value={item.title}
                    placeholder="标题（2~60 字）"
                    onChange={(event) => {
                      const next = [...milestones]
                      next[index] = { ...item, title: event.target.value }
                      setMilestones(next)
                    }}
                  />
                  <select
                    className="rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                    value={item.type}
                    onChange={(event) => {
                      const next = [...milestones]
                      next[index] = { ...item, type: event.target.value }
                      setMilestones(next)
                    }}
                  >
                    {MILESTONE_TYPES.map((type) => (
                      <option key={type.value} value={type.value} title={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </div>
                <textarea
                  className="w-full h-16 rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                  value={item.description ?? ''}
                  placeholder="说明"
                  onChange={(event) => {
                    const next = [...milestones]
                    next[index] = { ...item, description: event.target.value }
                    setMilestones(next)
                  }}
                />
                <div className="flex items-center gap-3">
                  <input
                    type="date"
                    className="rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                    value={(item.happenedAt ?? '').slice(0, 10)}
                    onChange={(event) => {
                      const next = [...milestones]
                      next[index] = { ...item, happenedAt: event.target.value }
                      setMilestones(next)
                    }}
                  />
                  <label className="flex items-center gap-1 text-[12px] text-text-secondary">
                    <input
                      type="checkbox"
                      checked={item.publicVisible}
                      onChange={(event) => {
                        const next = [...milestones]
                        next[index] = { ...item, publicVisible: event.target.checked }
                        setMilestones(next)
                      }}
                    />
                    公开
                  </label>
                  <button
                    type="button"
                    className="ml-auto text-[12px] text-cinnabar"
                    onClick={() => setMilestones(milestones.filter((_, i) => i !== index))}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-ink-ghost text-sm"
                onClick={() =>
                  setMilestones([
                    ...milestones,
                    { type: 'EVENT', title: '', description: '', happenedAt: '', publicVisible: true, sortOrder: milestones.length },
                  ])
                }
              >
                新增一条
              </button>
              <button type="button" className="btn-ink text-sm" disabled={saving} onClick={() => void saveMilestones()}>
                保存里程碑
              </button>
            </div>
          </div>
        )}

        {!loading && tab === 'works' && (
          <div className="space-y-3">
            {works.length === 0 && <p className="text-[12.5px] text-text-muted">还没有作品，点下面新增一条。</p>}
            {works.map((item, index) => (
              <div key={index} className="rounded-sm border border-rim p-3 space-y-2">
                <div className="flex gap-2">
                  <input
                    className="flex-1 rounded-sm border border-rim bg-transparent px-2 py-1 text-[13px]"
                    value={item.title}
                    placeholder="作品标题"
                    onChange={(event) => {
                      const next = [...works]
                      next[index] = { ...item, title: event.target.value }
                      setWorks(next)
                    }}
                  />
                  <select
                    className="rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                    value={item.type}
                    onChange={(event) => {
                      const next = [...works]
                      next[index] = { ...item, type: event.target.value }
                      setWorks(next)
                    }}
                  >
                    {WORK_TYPES.map((type) => (
                      <option key={type.value} value={type.value} title={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  className="w-full rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                  value={item.summary ?? ''}
                  placeholder="一句话摘要"
                  onChange={(event) => {
                    const next = [...works]
                    next[index] = { ...item, summary: event.target.value }
                    setWorks(next)
                  }}
                />
                <input
                  className="w-full rounded-sm border border-rim bg-transparent px-2 py-1 text-[12.5px]"
                  value={item.coverUrl ?? ''}
                  placeholder="封面图 URL（可空）"
                  onChange={(event) => {
                    const next = [...works]
                    next[index] = { ...item, coverUrl: event.target.value }
                    setWorks(next)
                  }}
                />
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1 text-[12px] text-text-secondary">
                    <input
                      type="checkbox"
                      checked={item.publicVisible}
                      onChange={(event) => {
                        const next = [...works]
                        next[index] = { ...item, publicVisible: event.target.checked }
                        setWorks(next)
                      }}
                    />
                    公开
                  </label>
                  <button
                    type="button"
                    className="ml-auto text-[12px] text-cinnabar"
                    onClick={() => setWorks(works.filter((_, i) => i !== index))}
                  >
                    删除
                  </button>
                </div>
              </div>
            ))}
            <div className="flex gap-2">
              <button
                type="button"
                className="btn-ink-ghost text-sm"
                onClick={() =>
                  setWorks([
                    ...works,
                    { type: 'BUILD', title: '', summary: '', coverUrl: '', publicVisible: true, sortOrder: works.length },
                  ])
                }
              >
                新增一条
              </button>
              <button type="button" className="btn-ink text-sm" disabled={saving} onClick={() => void saveWorks()}>
                保存作品
              </button>
            </div>
          </div>
        )}

        {!loading && tab === 'logs' && (
          <ul className="space-y-2">
            {logs.length === 0 && <li className="text-[12.5px] text-text-muted">还没有变更记录。</li>}
            {logs.map((item, index) => (
              <li key={index} className="rounded-sm border border-rim px-3 py-2 text-[12px]">
                <div className="flex justify-between gap-2">
                  <span className="text-text-primary">{String(item.action ?? item.type ?? '变更')}</span>
                  <span className="text-text-muted">{String(item.createdAt ?? item.at ?? '')}</span>
                </div>
                <p className="text-text-secondary mt-1">{String(item.reason ?? item.summary ?? '')}</p>
              </li>
            ))}
          </ul>
        )}
    </SideDrawer>
  )
}
