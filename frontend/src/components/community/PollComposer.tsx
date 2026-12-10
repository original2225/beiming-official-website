/**
 * 投票编辑表单 — 发帖页右栏与 /community/polls/new 共用。
 *
 * 为什么抽成一个组件：投票有十来项设置（标题/说明/选项/配图/多选/匿名/其他/
 * 起止时间/结果可见性），发帖页和独立发起页各写一遍必然走样，以后加字段还要改两处。
 * 这里只管「草稿长什么样」，不管提交 —— 提交时机两边不同（发帖要先拿到 postId）。
 */

import { useRef, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { ImagePlus, Plus, Trash2, X } from 'lucide-react'
import { uploadCommunityMedia } from '../../api/modules/community'

export const POLL_MAX_OPTIONS = 10
export const POLL_MIN_OPTIONS = 2
export const POLL_TITLE_MAX = 80
export const POLL_OPTION_MAX = 80
export const POLL_MAX_COVERS = 6

/**
 * 结果可见性三档：
 * AFTER_VOTE 投完才可见（默认，防没投的人跟风）
 * CLOSED_ONLY 结束后才可见（连投过的也要等，防所有人中途被票数带节奏）
 * ALWAYS 一直可见（站务决策类，票数本身就是讨论内容）
 */
export type PollResultsVisibility = 'AFTER_VOTE' | 'CLOSED_ONLY' | 'ALWAYS'

export interface PollOptionDraft {
  label: string
  /** 选项配图，一张。空串表示不带图。 */
  imageUrl: string
}

export interface PollDraft {
  title: string
  description: string
  options: PollOptionDraft[]
  /** 投票级封面图，多张。跟选项配图不是一回事。 */
  coverImages: string[]
  multiple: boolean
  maxChoices: number
  /** 不显示「谁投了什么」。后端字段名 anonymousResult，默认 true。 */
  anonymous: boolean
  /** datetime-local 原始值，空串表示不设。提交时才转 ISO。 */
  opensAt: string
  closesAt: string
  visibility: PollResultsVisibility
  /** 允许投票人自己填一个「其他」选项。 */
  allowOther: boolean
}

export function emptyPollDraft(): PollDraft {
  return {
    title: '',
    description: '',
    options: [{ label: '', imageUrl: '' }, { label: '', imageUrl: '' }],
    coverImages: [],
    multiple: false,
    maxChoices: 1,
    anonymous: true,
    opensAt: '',
    closesAt: '',
    visibility: 'AFTER_VOTE',
    allowOther: false,
  }
}

/** 多选上限不能超过实际选项数：勾了多选又把选项删到只剩两个时会出界。 */
export function effectiveMaxChoices(draft: PollDraft): number {
  const filled = draft.options.filter((item) => item.label.trim() !== '').length
  return draft.multiple ? Math.min(Math.max(draft.maxChoices, 1), Math.max(filled, 1)) : 1
}

/**
 * 校验并转成 POST /community/me/polls 的 body。
 * 返回 { payload } 或 { error }，调用方只负责把 error 显示出来。
 */
/** 校验结果用可辨识联合，调用方 `if (!built.ok)` 就能拿到 payload 或 error，不用猜。 */
export type PollBuildResult =
  | { ok: true; payload: Record<string, unknown> }
  | { ok: false; error: string }

export function buildPollPayload(draft: PollDraft): PollBuildResult {
  const filled = draft.options.filter((item) => item.label.trim() !== '')
  if (!draft.title.trim()) return { ok: false, error: '给投票起个标题。' }
  if (filled.length < POLL_MIN_OPTIONS) return { ok: false, error: `至少要有 ${POLL_MIN_OPTIONS} 个选项。` }

  const toInstant = (value: string) => (value ? new Date(value).toISOString() : undefined)
  const opensAt = toInstant(draft.opensAt)
  const closesAt = toInstant(draft.closesAt)
  if (opensAt && closesAt && new Date(opensAt) >= new Date(closesAt)) {
    return { ok: false, error: '结束时间要晚于开始时间。' }
  }

  return {
    ok: true,
    payload: {
      title: draft.title.trim(),
      description: draft.description.trim() || undefined,
      options: filled.map((item) => ({
        label: item.label.trim(),
        imageUrl: item.imageUrl || undefined,
      })),
      coverImages: draft.coverImages,
      multipleChoice: draft.multiple,
      minChoices: 1,
      maxChoices: effectiveMaxChoices(draft),
      anonymousResult: draft.anonymous,
      opensAt,
      closesAt,
      resultsVisibility: draft.visibility,
      allowOther: draft.allowOther,
    },
  }
}

interface PollComposerProps {
  value: PollDraft
  onChange: Dispatch<SetStateAction<PollDraft>>
  /** 发帖页右栏很窄，省掉一些辅助说明。 */
  compact?: boolean
  disabled?: boolean
}

const inputClass =
  'rounded-lg border border-rim bg-surface px-3 py-2 text-sm text-text-primary outline-none transition-colors duration-200 focus:border-indigo disabled:opacity-50'

export function PollComposer({ value, onChange, compact = false, disabled = false }: PollComposerProps) {
  // 上传失败只说一句，具体是哪张图靠上下文（选项行就在旁边）。
  const [uploadError, setUploadError] = useState('')
  const [uploadingKey, setUploadingKey] = useState('')
  const optionInputs = useRef<Array<HTMLInputElement | null>>([])

  const patch = (part: Partial<PollDraft> | ((prev: PollDraft) => Partial<PollDraft>)) =>
    onChange((prev) => ({ ...prev, ...(typeof part === 'function' ? part(prev) : part) }))

  const upload = async (file: File, apply: (url: string) => void, key: string) => {
    setUploadError('')
    setUploadingKey(key)
    try {
      const media = await uploadCommunityMedia(file)
      apply(media.url)
    } catch (error) {
      setUploadError(error instanceof Error ? error.message : '图片上传失败，请稍后再试。')
    } finally {
      setUploadingKey('')
    }
  }

  const onOptionImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    const index = Number(event.target.dataset.optionIndex)
    // 清空，否则同一张图选第二次不触发 change。
    event.target.value = ''
    if (!file || Number.isNaN(index)) return
    void upload(file, (url) => patch((prev) => ({
      options: prev.options.map((item, i) => (i === index ? { ...item, imageUrl: url } : item)),
    })), `option-${index}`)
  }

  const onCoverImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    void upload(file, (url) => patch((prev) => ({
      coverImages: prev.coverImages.length >= POLL_MAX_COVERS ? prev.coverImages : [...prev.coverImages, url],
    })), 'cover')
  }

  const updateOptionLabel = (index: number, label: string) =>
    patch((prev) => ({ options: prev.options.map((item, i) => (i === index ? { ...item, label } : item)) }))

  const addOption = () => {
    if (value.options.length >= POLL_MAX_OPTIONS) return
    patch((prev) => ({ options: [...prev.options, { label: '', imageUrl: '' }] }))
  }

  const removeOption = (index: number) => {
    if (value.options.length <= POLL_MIN_OPTIONS) return
    patch((prev) => ({ options: prev.options.filter((_, i) => i !== index) }))
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-1.5 text-xs text-text-secondary">
        投票标题
        <input
          value={value.title}
          onChange={(event) => patch({ title: event.target.value })}
          maxLength={POLL_TITLE_MAX}
          placeholder="例如：下个版本先做哪个玩法"
          disabled={disabled}
          className={inputClass}
        />
      </label>

      {!compact && (
        <label className="flex flex-col gap-1.5 text-xs text-text-secondary">
          说明（可选）
          <textarea
            value={value.description}
            onChange={(event) => patch({ description: event.target.value })}
            rows={2}
            placeholder="补充背景，让人知道为什么投这个"
            disabled={disabled}
            className={inputClass}
          />
        </label>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-xs text-text-secondary">
          投票封面图（可选，最多 {POLL_MAX_COVERS} 张）
        </span>
        <div className="flex flex-wrap items-center gap-2">
          {value.coverImages.map((url, index) => (
            <div key={`${url}-${index}`} className="group relative h-14 w-20 overflow-hidden rounded-md border border-rim">
              <img src={url} alt={`封面 ${index + 1}`} className="h-full w-full object-cover" />
              <button
                type="button"
                onClick={() => patch((prev) => ({ coverImages: prev.coverImages.filter((_, i) => i !== index) }))}
                disabled={disabled}
                aria-label={`移除封面 ${index + 1}`}
                className="absolute right-0.5 top-0.5 rounded-full bg-ink-900/70 p-0.5 text-text-primary opacity-0 transition-opacity duration-200 group-hover:opacity-100 focus-visible:opacity-100"
              >
                <X size={11} />
              </button>
            </div>
          ))}
          {value.coverImages.length < POLL_MAX_COVERS && (
            <label className="inline-flex h-14 w-20 cursor-pointer flex-col items-center justify-center gap-1 rounded-md border border-dashed border-rim text-[11px] text-text-muted transition-colors duration-200 hover:border-indigo/45 hover:text-indigo">
              <ImagePlus size={14} />
              {uploadingKey === 'cover' ? '上传中…' : '加封面'}
              <input type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={onCoverImage} disabled={disabled} />
            </label>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-xs text-text-secondary">
          选项（{POLL_MIN_OPTIONS}–{POLL_MAX_OPTIONS} 个，每个最多 {POLL_OPTION_MAX} 字）
        </span>
        {value.options.map((option, index) => (
          <div key={index} className="flex items-start gap-2">
            <div className="flex flex-1 flex-col gap-1.5">
              <input
                value={option.label}
                onChange={(event) => updateOptionLabel(index, event.target.value)}
                maxLength={POLL_OPTION_MAX}
                placeholder={`选项 ${index + 1}`}
                disabled={disabled}
                className={`${inputClass} w-full`}
              />
              {option.imageUrl && (
                <div className="relative h-16 w-24 overflow-hidden rounded-md border border-rim">
                  <img src={option.imageUrl} alt={`选项 ${index + 1} 配图`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    onClick={() => patch((prev) => ({
                      options: prev.options.map((item, i) => (i === index ? { ...item, imageUrl: '' } : item)),
                    }))}
                    disabled={disabled}
                    aria-label={`移除选项 ${index + 1} 的配图`}
                    className="absolute right-0.5 top-0.5 rounded-full bg-ink-900/70 p-0.5 text-text-primary"
                  >
                    <X size={11} />
                  </button>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => optionInputs.current[index]?.click()}
              disabled={disabled || Boolean(uploadingKey)}
              aria-label={`给选项 ${index + 1} 配图`}
              title="给这个选项配一张图"
              className="rounded-lg border border-rim p-2 text-text-muted transition-colors duration-200 enabled:hover:border-ochre enabled:hover:text-ochre disabled:opacity-40"
            >
              <ImagePlus size={14} />
            </button>
            <button
              type="button"
              onClick={() => removeOption(index)}
              disabled={disabled || value.options.length <= POLL_MIN_OPTIONS}
              aria-label={`删除选项 ${index + 1}`}
              className="rounded-lg border border-rim p-2 text-text-muted transition-colors duration-200 enabled:hover:border-cinnabar/50 enabled:hover:text-cinnabar disabled:opacity-40"
            >
              <Trash2 size={14} />
            </button>
            <input
              ref={(node) => {
                optionInputs.current[index] = node
              }}
              type="file"
              accept="image/png,image/jpeg,image/gif,image/webp"
              data-option-index={index}
              className="hidden"
              onChange={onOptionImage}
              disabled={disabled}
            />
          </div>
        ))}
        <button
          type="button"
          onClick={addOption}
          disabled={disabled || value.options.length >= POLL_MAX_OPTIONS}
          className="inline-flex w-fit items-center gap-1.5 rounded-full border border-rim px-3 py-1 text-xs text-text-secondary transition-colors duration-200 enabled:hover:border-indigo/45 enabled:hover:text-indigo disabled:opacity-40"
        >
          <Plus size={13} />
          加一个选项
        </button>
        {uploadError && <span className="text-xs text-cinnabar">{uploadError}</span>}
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-rim px-3 py-3">
        <label className="flex items-center gap-2 text-sm text-text-primary">
          <input
            type="checkbox"
            checked={value.multiple}
            onChange={(event) => patch({ multiple: event.target.checked })}
            disabled={disabled}
            className="h-3.5 w-3.5 accent-indigo"
          />
          允许多选
        </label>
        {value.multiple && (
          <label className="flex items-center gap-2 text-xs text-text-secondary">
            最多可选
            <input
              type="number"
              min={1}
              max={value.options.length}
              value={value.maxChoices}
              onChange={(event) => patch({ maxChoices: Number(event.target.value) || 1 })}
              disabled={disabled}
              className="w-16 rounded border border-rim bg-surface px-2 py-1 text-sm text-text-primary outline-none focus:border-indigo"
            />
            项
          </label>
        )}

        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input
            type="checkbox"
            checked={value.anonymous}
            onChange={(event) => patch({ anonymous: event.target.checked })}
            disabled={disabled}
            className="mt-0.5 h-3.5 w-3.5 accent-indigo"
          />
          <span>
            匿名投票
            <span className="mt-0.5 block text-[11px] text-text-muted">不显示谁投了什么。票数仍按设置公开。</span>
          </span>
        </label>

        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input
            type="checkbox"
            checked={value.allowOther}
            onChange={(event) => patch({ allowOther: event.target.checked })}
            disabled={disabled}
            className="mt-0.5 h-3.5 w-3.5 accent-indigo"
          />
          <span>
            允许填「其他」
            <span className="mt-0.5 block text-[11px] text-text-muted">选项都不合适时，投票人可以自己写一个。</span>
          </span>
        </label>
      </div>

      <div className="flex flex-col gap-2 rounded-lg border border-rim px-3 py-3">
        <span className="text-xs text-text-secondary">投票时间（都可留空）</span>
        <label className="flex items-center gap-2 text-xs text-text-secondary">
          开始
          <input
            type="datetime-local"
            value={value.opensAt}
            onChange={(event) => patch({ opensAt: event.target.value })}
            disabled={disabled}
            className="flex-1 rounded border border-rim bg-surface px-2 py-1 text-sm text-text-primary outline-none focus:border-indigo"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-text-secondary">
          结束
          <input
            type="datetime-local"
            value={value.closesAt}
            onChange={(event) => patch({ closesAt: event.target.value })}
            disabled={disabled}
            className="flex-1 rounded border border-rim bg-surface px-2 py-1 text-sm text-text-primary outline-none focus:border-indigo"
          />
        </label>
        {!compact && (
          <span className="text-[11px] text-text-muted">到点自动停止收票；结束时间过后结果一律公开。</span>
        )}
      </div>

      <fieldset className="flex flex-col gap-2 rounded-lg border border-rim px-3 py-3">
        <legend className="px-1 text-xs text-text-secondary">结果什么时候公开</legend>
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input
            type="radio"
            name="poll-visibility"
            checked={value.visibility === 'AFTER_VOTE'}
            onChange={() => patch({ visibility: 'AFTER_VOTE' })}
            disabled={disabled}
            className="mt-0.5 accent-indigo"
          />
          <span>
            投票之后才可见
            <span className="mt-0.5 block text-[11px] text-text-muted">防止看别人投什么再跟，适合有争议的选择</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input
            type="radio"
            name="poll-visibility"
            checked={value.visibility === 'CLOSED_ONLY'}
            onChange={() => patch({ visibility: 'CLOSED_ONLY' })}
            disabled={disabled}
            className="mt-0.5 accent-indigo"
          />
          <span>
            结束后才可见
            <span className="mt-0.5 block text-[11px] text-text-muted">谁都看不到中间票数，避免中途被带节奏</span>
          </span>
        </label>
        <label className="flex items-start gap-2 text-sm text-text-primary">
          <input
            type="radio"
            name="poll-visibility"
            checked={value.visibility === 'ALWAYS'}
            onChange={() => patch({ visibility: 'ALWAYS' })}
            disabled={disabled}
            className="mt-0.5 accent-indigo"
          />
          <span>
            一直可见
            <span className="mt-0.5 block text-[11px] text-text-muted">适合站务决策，票数本身就是讨论的一部分</span>
          </span>
        </label>
      </fieldset>
    </div>
  )
}
