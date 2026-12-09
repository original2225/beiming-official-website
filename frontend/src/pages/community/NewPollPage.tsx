/**
 * 发起投票 — /community/polls/new
 *
 * 2026-12-09 花蝉定的两种入口，这是「单独发起」那条（另一条是发帖时带）。
 * 单独发起的投票不挂帖子（后端 postId 传空），所以这里不做「选帖子」。
 *
 * 两个要给发起人讲清楚的点：
 * 1. 结果什么时候公开 —— 默认投票后可见（防从众），也可以一直公开。
 * 2. 建出来是 DRAFT，不会自动出现，得等管理员开放；页面上写清楚，否则人会以为发失败了。
 */

import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Plus, Trash2 } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { BackNav } from '../../components/content/BackNav'
import { InkBanner } from '../../components/community/InkBanner'
import { InkStroke } from '../../components/common/InkStroke'
import { createPoll } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { ApiError } from '../../types/api'

const MAX_OPTIONS = 10
const MIN_OPTIONS = 2

type Visibility = 'AFTER_VOTE' | 'ALWAYS'

export function NewPollPage() {
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [options, setOptions] = useState<string[]>(['', ''])
  const [multiple, setMultiple] = useState(false)
  const [maxChoices, setMaxChoices] = useState(1)
  const [visibility, setVisibility] = useState<Visibility>('AFTER_VOTE')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  const addOption = () => {
    if (options.length >= MAX_OPTIONS) return
    setOptions((prev) => [...prev, ''])
  }

  const removeOption = (index: number) => {
    if (options.length <= MIN_OPTIONS) return
    setOptions((prev) => prev.filter((_, i) => i !== index))
  }

  const updateOption = (index: number, value: string) => {
    setOptions((prev) => prev.map((item, i) => (i === index ? value : item)))
  }

  // 多选上限不能超过实际选项数，勾了多选又把选项删到只剩 2 个时会出界。
  const effectiveMax = multiple ? Math.min(Math.max(maxChoices, 1), options.length) : 1

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (busy) return
    setError('')
    setNotice('')

    const cleanOptions = options.map((item) => item.trim()).filter((item) => item !== '')
    if (!title.trim()) {
      setError('给投票起个标题。')
      return
    }
    if (cleanOptions.length < MIN_OPTIONS) {
      setError(`至少要有 ${MIN_OPTIONS} 个选项。`)
      return
    }

    setBusy(true)
    try {
      await createPoll({
        title: title.trim(),
        description: description.trim() || undefined,
        options: cleanOptions.map((label) => ({ label })),
        multipleChoice: multiple,
        minChoices: 1,
        maxChoices: effectiveMax,
        resultsVisibility: visibility,
        reason: '发起社区投票',
        idempotencyKey: `poll-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      })
      // 建出来是 DRAFT，不会立刻出现在投票广场 —— 说清楚再跳。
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

      <form onSubmit={submit} className="flex flex-col gap-4">
        <label className="flex flex-col gap-1.5 text-xs text-text-secondary">
          标题
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={80}
            placeholder="例如：下个版本先做哪个玩法"
            className="rounded-lg border border-rim bg-surface px-3 py-2 text-sm text-text-primary outline-none transition-colors duration-200 focus:border-indigo"
          />
        </label>

        <label className="flex flex-col gap-1.5 text-xs text-text-secondary">
          说明（可选）
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            rows={3}
            placeholder="补充背景，让人知道为什么投这个"
            className="rounded-lg border border-rim bg-surface px-3 py-2 text-sm text-text-primary outline-none transition-colors duration-200 focus:border-indigo"
          />
        </label>

        <div className="flex flex-col gap-2">
          <span className="text-xs text-text-secondary">
            选项（{MIN_OPTIONS}–{MAX_OPTIONS} 个，每个最多 80 字）
          </span>
          {options.map((option, index) => (
            <div key={index} className="flex items-center gap-2">
              <input
                value={option}
                onChange={(event) => updateOption(index, event.target.value)}
                maxLength={80}
                placeholder={`选项 ${index + 1}`}
                className="flex-1 rounded-lg border border-rim bg-surface px-3 py-2 text-sm text-text-primary outline-none transition-colors duration-200 focus:border-indigo"
              />
              <button
                type="button"
                onClick={() => removeOption(index)}
                disabled={options.length <= MIN_OPTIONS}
                aria-label={`删除选项 ${index + 1}`}
                className="rounded-lg border border-rim p-2 text-text-muted transition-colors duration-200 enabled:hover:border-cinnabar/50 enabled:hover:text-cinnabar disabled:opacity-40"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))}
          <button
            type="button"
            onClick={addOption}
            disabled={options.length >= MAX_OPTIONS}
            className="inline-flex w-fit items-center gap-1.5 rounded-full border border-rim px-3 py-1 text-xs text-text-secondary transition-colors duration-200 enabled:hover:border-indigo/45 enabled:hover:text-indigo disabled:opacity-40"
          >
            <Plus size={13} />
            加一个选项
          </button>
        </div>

        <div className="flex flex-col gap-2 rounded-lg border border-rim px-3 py-3">
          <label className="flex items-center gap-2 text-sm text-text-primary">
            <input
              type="checkbox"
              checked={multiple}
              onChange={(event) => setMultiple(event.target.checked)}
              className="h-3.5 w-3.5 accent-indigo"
            />
            允许多选
          </label>
          {multiple && (
            <label className="flex items-center gap-2 text-xs text-text-secondary">
              最多可选
              <input
                type="number"
                min={1}
                max={options.length}
                value={effectiveMax}
                onChange={(event) => setMaxChoices(Number(event.target.value) || 1)}
                className="w-16 rounded border border-rim bg-surface px-2 py-1 text-sm text-text-primary outline-none focus:border-indigo"
              />
              项
            </label>
          )}
        </div>

        <fieldset className="flex flex-col gap-2 rounded-lg border border-rim px-3 py-3">
          <legend className="px-1 text-xs text-text-secondary">结果什么时候公开</legend>
          <label className="flex items-start gap-2 text-sm text-text-primary">
            <input
              type="radio"
              name="visibility"
              checked={visibility === 'AFTER_VOTE'}
              onChange={() => setVisibility('AFTER_VOTE')}
              className="mt-0.5 accent-indigo"
            />
            <span>
              投票之后才可见
              <span className="mt-0.5 block text-[11px] text-text-muted">防止大家看别人投什么再跟，适合有争议的选择</span>
            </span>
          </label>
          <label className="flex items-start gap-2 text-sm text-text-primary">
            <input
              type="radio"
              name="visibility"
              checked={visibility === 'ALWAYS'}
              onChange={() => setVisibility('ALWAYS')}
              className="mt-0.5 accent-indigo"
            />
            <span>
              一直可见
              <span className="mt-0.5 block text-[11px] text-text-muted">适合站务决策，票数本身就是讨论的一部分</span>
            </span>
          </label>
        </fieldset>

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