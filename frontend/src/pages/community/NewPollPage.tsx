/**
 * 发起投票 — /community/polls/new
 *
 * 2026-12-09 花蝉定的两种入口，这是「单独发起」那条（另一条是发帖时带）。
 * 单独发起的投票不挂帖子（后端 postId 传空），所以这里不做「选帖子」。
 *
 * 表单本体在 PollComposer 里 —— 发帖页右栏用的是同一个组件，
 * 这样「匿名 / 起止时间 / 结果可见性」这些字段在两条入口上永远一致。
 *
 * 建出来是 DRAFT，不会自动出现，得等管理员开放；页面上写清楚，否则人会以为发失败了。
 */

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { BackNav } from '../../components/content/BackNav'
import { InkBanner } from '../../components/community/InkBanner'
import { InkStroke } from '../../components/common/InkStroke'
import { PollComposer, buildPollPayload, emptyPollDraft } from '../../components/community/PollComposer'
import type { PollDraft } from '../../components/community/PollComposer'
import { createPoll } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { ApiError } from '../../types/api'

export function NewPollPage() {
  const navigate = useNavigate()
  const [draft, setDraft] = useState<PollDraft>(emptyPollDraft)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError('')
    setNotice('')

    const built = buildPollPayload(draft)
    if (!built.ok) {
      setError(built.error)
      return
    }

    setBusy(true)
    try {
      await createPoll({
        ...built.payload,
        reason: '发起社区投票',
        idempotencyKey: `poll-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      })
      setNotice('投票已建好，等管理员开放后就会出现在投票广场。')
      navigate(ROUTES.POLLS, { replace: false })
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '发起失败，请稍后再试。')
    } finally {
      setBusy(false)
    }
  }

  return (
    <PageLayout variant="public">
      <BackNav to={ROUTES.POLLS} label="投票" />
      <InkBanner title="发起投票" seal="票" subtitle="建好之后由管理员开放" />
      <InkStroke />

      <form onSubmit={submit} className="flex max-w-2xl flex-col gap-4">
        <PollComposer value={draft} onChange={setDraft} disabled={busy} />

        {error && <span className="text-xs text-cinnabar">{error}</span>}
        {notice && <span className="text-xs text-jade">{notice}</span>}

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={busy}
            className="rounded-full border border-ochre/50 px-5 py-1.5 text-sm text-ochre transition-colors duration-200 enabled:hover:bg-ochre/10 disabled:opacity-50"
          >
            {busy ? '提交中…' : '发起投票'}
          </button>
          <button
            type="button"
            onClick={() => navigate(ROUTES.POLLS)}
            className="text-xs text-text-muted transition-colors duration-200 hover:text-text-secondary"
          >
            取消
          </button>
        </div>
      </form>
    </PageLayout>
  )
}
