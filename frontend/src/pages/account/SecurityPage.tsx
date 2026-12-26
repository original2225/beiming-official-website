/**
 * 账号安全页 — 修改密码、Minecraft 绑定/解绑
 */

import { useEffect, useState } from 'react'
import { PageLayout } from '../../components/layout/PageLayout'
import { FormField } from '../../components/forms/FormField'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import {
  changePassword,
  bindMinecraft,
  unbindMinecraftBinding,
  getMinecraftBindings,
  exportMyData,
  type MinecraftBindingView,
} from '../../api/modules/account'
import { ApiError } from '../../types/api'
import { MfaSection } from '../../components/account/MfaSection'

/** 游戏平台 —— 顺序按花蝉定的优先级：正版 > LittleSkin > 北冥皮肤站 > 离线 */
const PLATFORMS = [
  { value: 'MOJANG', label: 'Mojang 正版', hint: '买了正版、用微软账号登录的' },
  { value: 'LITTLESKIN', label: 'LittleSkin 外置登录', hint: '在 littleskin.cn 注册的外置账号' },
  { value: 'BEIMING', label: '北冥皮肤站', hint: '在 skinserver.beiming.games 注册的账号' },
  { value: 'OFFLINE', label: '离线服', hint: '整合包服这类离线入口，UUID 由昵称算出来' },
] as const

export function SecurityPage() {
  const [oldPwd, setOldPwd] = useState('')
  const [newPwd, setNewPwd] = useState('')
  const [pwdMsg, setPwdMsg] = useState('')

  const [mcName, setMcName] = useState('')
  const [mcPlatform, setMcPlatform] = useState<(typeof PLATFORMS)[number]['value']>('MOJANG')
  const [mcMsg, setMcMsg] = useState('')
  const [mcOk, setMcOk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [exportMsg, setExportMsg] = useState('')

  // 直接调 API 而非 useRequest().run：run 内部 catch 吞掉异常、不 rethrow，
  // 会让下面这些 try/catch 永远进不了 catch —— 改密码/绑定失败还提示「已修改/绑定成功」（假成功）。
  const handleExport = async () => {
    setExportMsg('')
    try {
      const view = await exportMyData()
      const blob = new Blob([JSON.stringify(view, null, 2)], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `beiming-data-${view.generatedAt.slice(0, 10)}.json`
      link.click()
      URL.revokeObjectURL(url)
      setExportMsg('已导出。')
    } catch {
      setExportMsg('导出失败，请稍后再试。')
    }
  }

  const handlePassword = async (e: React.FormEvent) => {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    try {
      await changePassword({ oldPassword: oldPwd, newPassword: newPwd })
      setPwdMsg('密码已修改')
    } catch (e) {
      setPwdMsg(e instanceof ApiError ? e.message : '修改失败')
    } finally {
      setBusy(false)
    }
  }

  /**
   * 多游戏账号绑定（2026-12-26 花蝉：「游戏账号可以绑定多个…每多一个绑定则需要向管理员
   * 申请(可以使用邀请码绑定)」）。列表从 /me/minecraft-bindings 读，不再只看 user 里的
   * 单个 minecraftBinding —— 那个字段只代表主绑定，拿来渲染列表会永远只显示一个。
   */
  const [bindings, setBindings] = useState<MinecraftBindingView[]>([])
  const [grantCode, setGrantCode] = useState('')

  const reloadBindings = async () => {
    try {
      setBindings(await getMinecraftBindings())
    } catch {
      // 列表读不到不影响绑/解绑主流程，静默退回空列表
    }
  }

  useEffect(() => {
    void reloadBindings()
  }, [])

  const handleBind = async () => {
    setMcOk(false)
    if (!/^[A-Za-z0-9_]{3,16}$/.test(mcName.trim())) {
      setMcMsg('游戏昵称需 3-16 位，只能用字母、数字、下划线')
      return
    }
    if (busy) return
    setBusy(true)
    try {
      await bindMinecraft({
        minecraftName: mcName.trim(),
        minecraftPlatform: mcPlatform,
        ...(grantCode.trim() ? { bindingGrantCode: grantCode.trim() } : {}),
      })
      setMcMsg('绑定成功')
      setMcOk(true)
      setMcName('')
      setGrantCode('')
      await reloadBindings()
    } catch (e) {
      // 带上后端具体原因（43102 = 该平台查不到这个名字；42105 = 第二个起需要授权）
      setMcMsg(e instanceof ApiError ? e.message : '绑定失败')
    } finally {
      setBusy(false)
    }
  }

  /** 解绑其中一个（2026-12-26）；解掉主绑定后端会自动把最早的提为主绑定。 */
  const handleUnbindOne = async (bindingId: string) => {
    if (busy) return
    setBusy(true)
    try {
      await unbindMinecraftBinding(bindingId)
      setMcMsg('已解绑')
      setMcOk(true)
      await reloadBindings()
    } catch (e) {
      setMcMsg(e instanceof ApiError ? e.message : '解绑失败')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageLayout variant="account">
      <div className="mb-6">
        <div className="flex items-center gap-3 mb-2">
          <Seal text="安" />
          <h1 className="font-display text-2xl text-indigo">账号安全</h1>
        </div>
        <InkStroke />
      </div>

      <div className="panel-ink p-4 mb-6">
        <h2 className="font-display text-sm text-ochre mb-3">修改密码</h2>
        <form onSubmit={handlePassword} className="flex flex-col gap-3 max-w-xs">
          <FormField label="当前密码">
            <input type="password" value={oldPwd} onChange={(e) => setOldPwd(e.target.value)} className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo" required />
          </FormField>
          <FormField label="新密码">
            <input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo" required />
            <span className="text-xs text-text-muted mt-1">6-128 位，至少含两类字符（字母、数字、符号任选两类）</span>
          </FormField>
          <button type="submit" className="btn-ink text-xs self-start">修改密码</button>
          {pwdMsg && <span className="text-xs text-jade">{pwdMsg}</span>}
        </form>
      </div>

      <MfaSection />

      <section className="panel-ink p-4 mb-6">
        <h2 className="font-display text-sm text-ochre mb-3">我的数据</h2>
        <p className="text-xs text-text-muted mb-3">
          导出一份 JSON：账号信息、成员档案、最近 100 条站内消息。不包含密码，也不会发给别人。
        </p>
        <button type="button" onClick={handleExport} className="btn-ink-ghost text-xs">导出我的数据</button>
        {exportMsg && <p className="text-xs text-jade mt-2">{exportMsg}</p>}
      </section>

      <div className="panel-ink p-4">
        <h2 className="font-display text-sm text-ochre mb-3">游戏账号绑定</h2>

        {/* 绑定列表（2026-12-26 多绑定）：主绑定带「主」标。老用户第一条就是原来的那个绑定。 */}
        {bindings.length > 0 && (
          <ul className="mb-4 space-y-2" aria-label="已绑定的游戏账号">
            {bindings.map((binding) => (
              <li key={binding.bindingId} className="flex flex-wrap items-center justify-between gap-2 border border-rim px-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm">
                    <span className="font-mono text-indigo">{binding.minecraftId}</span>
                    {binding.primary && (
                      <span className="ml-2 rounded-sm border border-jade/40 bg-jade/10 px-1.5 py-0.5 text-[10px] text-jade">主</span>
                    )}
                  </p>
                  <p className="text-[11px] text-text-muted">
                    平台：{PLATFORMS.find((p) => p.value === binding.source)?.label ?? binding.source}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleUnbindOne(binding.bindingId)}
                  className="btn-ink-danger text-xs px-3 py-1"
                >
                  解绑
                </button>
              </li>
            ))}
          </ul>
        )}

        <p className="text-xs text-text-muted mb-3">
          选择你在哪个平台玩，再填那个平台上的游戏昵称。服务端会去对应平台查这个昵称是否存在，
          查不到会明确告诉你——不会静默绑上一个查无此人的名字。
          {bindings.length > 0 && ' 首个绑定免费；再绑一个需要管理员授权（绑定授权邀请码，或管理员直接放行额度）。'}
        </p>
        <div className="flex flex-col gap-3 max-w-md">
          <FormField label="游戏平台">
            <select
              value={mcPlatform}
              onChange={(e) => setMcPlatform(e.target.value as typeof mcPlatform)}
              className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
            >
              {PLATFORMS.map((p) => (
                <option key={p.value} value={p.value}>{p.label}</option>
              ))}
            </select>
            <span className="text-xs text-text-muted mt-1">
              {PLATFORMS.find((p) => p.value === mcPlatform)?.hint}
            </span>
          </FormField>
          <div className="flex items-end gap-3">
            <FormField label="游戏昵称">
              <input
                type="text"
                value={mcName}
                onChange={(e) => setMcName(e.target.value)}
                placeholder="3-16 位字母、数字或下划线"
                className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
              />
            </FormField>
            <button onClick={handleBind} className="btn-ink text-xs">绑定</button>
          </div>
          {/* 已有绑定时才显示授权码输入：第一个绑定免费，别让人白填一个码。 */}
          {bindings.length > 0 && (
            <FormField label="绑定授权码（再绑一个需要）">
              <input
                type="text"
                value={grantCode}
                onChange={(e) => setGrantCode(e.target.value)}
                placeholder="管理员发的绑定授权邀请码"
                className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-1 text-sm rounded-md outline-none focus:border-indigo"
              />
              <span className="text-xs text-text-muted mt-1">没有授权码时，请找管理员直接放行绑定额度。</span>
            </FormField>
          )}
        </div>

        {mcMsg && (
          <p className={`text-xs mt-3 ${mcOk ? 'text-jade' : 'text-cinnabar'}`}>{mcMsg}</p>
        )}

        <p className="text-xs text-text-muted mt-4 pt-3 border-t border-ink-600">
          正版服与 LittleSkin 服需要白名单，绑定后请联系管理按 <code className="text-ochre">multilogin whitelist add</code> 核对；
          北冥皮肤站与离线服不需要白名单。绑定只校验昵称存在，所有权以管理核对为准。
        </p>
      </div>
    </PageLayout>
  )
}
