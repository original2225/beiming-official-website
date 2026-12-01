/**
 * 个人档案页 — 头像、联系方式（QQ / 邮箱）、Minecraft 绑定状态
 *
 * 硬约束（docs/api-reference.md）：qqVerified / emailVerified 恒为 false。
 * 腾讯没开放验证接口、本仓也没有 SMTP 通道，所以界面必须如实显示「未验证」，
 * 不许用绿色对勾或「已绑定」话术掩盖。Minecraft 是「认领」不是「验证」。
 */

import { useEffect, useRef, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { FormField } from '../../components/forms/FormField'
import { useRequest } from '../../hooks/useRequest'
import {
  getMyProfile, uploadAvatar, updateContacts, getMe, sendEmailCode, verifyEmailCode,
} from '../../api/modules/account'
import { useCurrentUser } from '../../hooks/useCurrentUser'
import { useAuthStore } from '../../store/authStore'
import { ApiError } from '../../types/api'
import type { ProfileView } from '../../types/view-models'

const MAX_AVATAR_BYTES = 2 * 1024 * 1024

/** 卡片小标题：统一的大写小字，和左栏导航的视觉层级对齐。 */
function CardTitle({ children }: { children: string }) {
  return (
    <h2 className="text-[11px] font-medium uppercase tracking-[0.12em] text-ochre">{children}</h2>
  )
}

export function ProfilePage() {
  const user = useCurrentUser()
  const setUser = useAuthStore((s) => s.setUser)
  const { data, loading, run } = useRequest<ProfileView>()

  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [qq, setQq] = useState('')
  const [email, setEmail] = useState('')
  /** 验证码是否已发出（发出后才显示输入框）。 */
  const [codeSent, setCodeSent] = useState(false)
  const [code, setCode] = useState('')

  useEffect(() => { run(() => getMyProfile()) }, [run])

  // 进页面必须重新拉一次 /auth/me：登录态里的 user 是登录那一刻的快照，
  // 联系方式（qqNumber/email）在别的设备或后台改过就显示不出来。
  // 2026-12-01 的「存了看不见」就是只刷了 profile、没刷 user。
  useEffect(() => {
    getMe().then(setUser).catch(() => { /* 拉不到就沿用快照，不挡页面 */ })
  }, [setUser])

  // 只在服务端值变化时回填，不会打断正在输入的内容。
  useEffect(() => { setQq(user?.qqNumber ?? '') }, [user?.qqNumber])
  useEffect(() => { setEmail(user?.email ?? '') }, [user?.email])

  const fail = (e: unknown, fallback: string) => setMsg(e instanceof ApiError ? e.message : fallback)

  /** 头像/联系方式都挂在 profile 与 auth 两处，改完两边一起刷。 */
  const refreshBoth = async () => {
    await run(() => getMyProfile())
    setUser(await getMe())
  }

  const handleFile = async (file?: File) => {
    if (!file) return
    if (file.size > MAX_AVATAR_BYTES) {
      setMsg('头像不能超过 2 MB')
      if (fileRef.current) fileRef.current.value = ''
      return
    }
    setBusy(true)
    try {
      await uploadAvatar(file)
      // 到这里文件已经在服务端了。下面那句提示必须先落下去：
      // refreshBoth 里任何一个请求（getMyProfile / getMe）抛错都会掉进 catch 显示「上传失败」，
      // 而头像其实早传好了 —— 2026-12-01 花蝉连报三次「上传不了头像」就是这个假失败。
      setMsg('头像已更新')
      window.dispatchEvent(new CustomEvent('beiming:avatar-updated'))
      try {
        await refreshBoth()
      } catch {
        /* 刷新失败不影响上传结果，页面下次进入会自己重新取 */
      }
    } catch (e) {
      fail(e, '上传失败')
    } finally {
      setBusy(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  const handleSaveContacts = async () => {
    const body: { qqNumber?: string; email?: string; reason?: string } = { reason: '用户更新联系方式' }
    if (qq.trim()) body.qqNumber = qq.trim()
    if (email.trim()) body.email = email.trim()
    if (!body.qqNumber && !body.email) {
      setMsg('QQ 号和邮箱至少填一项')
      return
    }
    setBusy(true)
    try {
      await updateContacts(body)
      setMsg('联系方式已保存（未验证）')
      // 刷新单独一层：档案接口可能因档案未建/会话抖动抛错，
      // 但保存本身已经成功，不能把它报成「保存失败」（2026-11-30 的假失败）。
      try { await refreshBoth() } catch { /* 刷新失败不影响保存结果 */ }
    } catch (e) {
      fail(e, '保存失败')
    } finally {
      setBusy(false)
    }
  }

  /**
   * 发邮箱验证码。走真 SMTP：后端没配通道会回 43121「mail channel not configured」，
   * 这里如实显示，不假装发出去了。
   */
  const handleSendCode = async () => {
    const target = email.trim()
    if (!target) { setMsg('先填 QQ 邮箱'); return }
    setBusy(true)
    try {
      await sendEmailCode(target)
      setCodeSent(true)
      setMsg('验证码已发到 ' + target + '，10 分钟内有效')
    } catch (e) {
      fail(e, '发送验证码失败')
    } finally {
      setBusy(false)
    }
  }

  /** 校验验证码；通过后后端把 email_verified 置 true。 */
  const handleVerifyCode = async () => {
    const target = email.trim()
    if (!/^\d{6}$/.test(code.trim())) { setMsg('验证码是 6 位数字'); return }
    setBusy(true)
    try {
      await verifyEmailCode(target, code.trim())
      setMsg('邮箱已验证')
      setCodeSent(false)
      setCode('')
      try { await refreshBoth() } catch { /* 刷新失败不影响验证结果 */ }
    } catch (e) {
      fail(e, '验证失败')
    } finally {
      setBusy(false)
    }
  }

  const avatarUrl = data?.avatarUrl ?? null

  return (
    <PageLayout variant="account">
      <div className="mb-6">
        <h1 className="font-display text-xl text-text-primary">个人档案</h1>
        <p className="mt-1 text-xs text-text-secondary">头像、联系方式与账号绑定</p>
      </div>

      {loading && <LoadingState />}

      {/* 头像 */}
      <section className="panel-ink p-5">
        <CardTitle>头像</CardTitle>
        <div className="mt-4 flex items-center gap-5">
          {avatarUrl ? (
            <img
              src={avatarUrl}
              alt="我的头像"
              className="h-20 w-20 rounded-full border border-ink/15 object-cover"
            />
          ) : (
            <div className="grid h-20 w-20 place-items-center rounded-full border border-dashed border-ink/25 text-[11px] text-text-muted">
              暂无头像
            </div>
          )}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="rounded-full border border-ochre/45 px-3.5 py-1.5 text-xs text-ochre
                  transition-colors hover:border-ochre/75 hover:bg-ochre/10 disabled:opacity-50"
              >
              {avatarUrl ? '更换头像' : '上传头像'}
              </button>
            </div>
            <span className="text-[11px] text-text-secondary">
              PNG / JPG / GIF / WebP，不超过 2 MB
            </span>
          </div>
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </section>

      {user && (
        <section className="panel-ink mt-4 p-5">
          <CardTitle>账号</CardTitle>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-text-muted">用户名</dt>
              <dd className="font-display text-text-primary">{user.username}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-text-muted">角色</dt>
              <dd className="text-text-primary">{user.role}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-text-muted">Minecraft</dt>
              <dd>
                {user.minecraftName
                  ? <span className="text-indigo">{user.minecraftName}</span>
                  : <span className="text-text-muted">未认领</span>}
              </dd>
            </div>
            {data?.groupName && (
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-text-muted">成员组</dt>
                <dd className="text-text-primary">{data.groupName}</dd>
              </div>
            )}
            {!!data?.milestones?.length && (
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-text-muted">事迹</dt>
                <dd className="text-text-primary">{data.milestones.length} 项</dd>
              </div>
            )}
          </dl>
        </section>
      )}

      {/* 联系方式 */}
      <section className="panel-ink mt-4 p-5">
        <CardTitle>联系方式</CardTitle>
        <p className="mt-2 text-[11px] leading-relaxed text-text-secondary">
          用于找回账号时联系我们。邮箱可以收验证码验证；QQ 号暂不做验证。
        </p>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <FormField label="QQ 号">
            <input
              value={qq}
              onChange={(e) => setQq(e.target.value)}
              placeholder="5–12 位数字"
              inputMode="numeric"
              className="rounded-md border border-ink/15 bg-transparent px-3 py-2 text-sm
                text-text-primary placeholder:text-text-muted focus:border-ochre/50 focus:outline-none"
            />
          </FormField>
          <FormField label="QQ 邮箱">
            <div className="flex items-center gap-2">
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="example@qq.com"
                className="flex-1 rounded-md border border-ink/15 bg-transparent px-3 py-2 text-sm
                  text-text-primary placeholder:text-text-muted focus:border-ochre/50 focus:outline-none"
              />
              <button
                type="button"
                disabled={busy}
                onClick={handleSendCode}
                className="shrink-0 rounded-full border border-ochre/45 px-3 py-1.5 text-xs text-ochre
                  transition-colors hover:border-ochre/75 hover:bg-ochre/10 disabled:opacity-50"
              >
                {codeSent ? '重新发送' : '发送验证码'}
              </button>
            </div>
          </FormField>
          {codeSent && (
            <FormField label="邮箱验证码">
              <div className="flex items-center gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="6 位数字"
                  inputMode="numeric"
                  maxLength={6}
                  className="flex-1 rounded-md border border-ink/15 bg-transparent px-3 py-2 text-sm
                    text-text-primary placeholder:text-text-muted focus:border-ochre/50 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleVerifyCode}
                  className="shrink-0 rounded-full bg-ochre/12 px-4 py-1.5 text-xs font-medium text-ochre
                    transition-colors hover:bg-ochre/20 disabled:opacity-50"
                >
                  验证
                </button>
              </div>
            </FormField>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
          <button
            type="button"
            disabled={busy}
            onClick={handleSaveContacts}
            className="rounded-full bg-ochre/12 px-4 py-1.5 text-xs font-medium text-ochre
              transition-colors hover:bg-ochre/20 disabled:opacity-50"
          >
            保存
          </button>
          {user?.qqNumber && (
            <span className="text-[11px] text-text-muted">当前 QQ：{user.qqNumber}（未验证）</span>
          )}
          {user?.email && (
            <span className={user.emailVerified ? 'text-[11px] text-indigo-ink' : 'text-[11px] text-text-muted'}>
              当前邮箱：{user.email}（{user.emailVerified ? '已验证' : '未验证'}）
            </span>
          )}
        </div>

        {msg && <p className="mt-3 text-xs text-cinnabar">{msg}</p>}
      </section>

      <p className="mt-5 text-[11px] text-text-secondary">
        Minecraft 认领与密码修改在「账号安全」页。
      </p>
    </PageLayout>
  )
}
