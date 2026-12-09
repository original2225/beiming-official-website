/**
 * 发帖页 — 创建新帖
 *
 * 后端 POST /community/me/posts 只创建草稿（DRAFT），公开列表只显示
 * APPROVED，所以创建成功后还要调用 submit 进入审核，否则帖子不会出现在
 * 任何列表里。两步的失败分开提示，避免用户以为帖子丢了。
 *
 * 字段限制取自后端校验：标题 2~80 字，正文 1~20000 字；前端先校验并逐项
 * 提示，不让用户提交后才收到一句笼统的失败。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { ImagePlus, Loader2, Send, Video } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { FormField } from '../../components/forms/FormField'
import { LoadingState } from '../../components/feedback/LoadingState'
import { TagChip } from '../../components/community/TagChip'
import { TopicHighlightTextarea, extractTopics } from '../../components/community/TopicHighlightTextarea'
import { MarkdownPreview } from '../../components/community/MarkdownPreview'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { usePermissions } from '../../hooks/usePermissions'
import {
  createPost,
  getBoards,
  getPost,
  getTopics,
  submitPost,
  updateMyPost,
  uploadCommunityMedia,
  type TopicView,
} from '../../api/modules/community'
import { createPoll } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import { ApiError } from '../../types/api'
import { toBoard, type CommunityBoard } from './communityAdapters'

const TITLE_MAX = 80
const BODY_MAX = 20000

interface FieldErrors {
  boardId?: string
  title?: string
  body?: string
}

function newIdempotencyKey(): string {
  return `web-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function readPostId(value: unknown): string | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const postId = (value as { postId?: unknown }).postId
  return typeof postId === 'string' ? postId : undefined
}

export function NewPostPage() {
  // 话题开设门槛分两档：普通用户要连续发帖三天，HELPER/ADMIN/OWNER 不受限
  // （后端 filterTopicsByStreak 同步豁免），所以提示文案也得跟着变。
  const { hasRole } = usePermissions()
  const canOpenTopicFreely = hasRole('HELPER')
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [boardId, setBoardId] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [topics, setTopics] = useState<TopicView[]>([])
  const [lastCreateResult, setLastCreateResult] = useState<{ skippedTopics?: string[] } | null>(null)
  const [mode, setMode] = useState<'edit' | 'preview'>('edit')
  // 附件上传：一次只传一个，传的过程中把按钮禁掉，避免有人连点堆出几个并发大文件。
  const [uploading, setUploading] = useState<'IMAGE' | 'VIDEO' | null>(null)
  const [uploadError, setUploadError] = useState('')
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const videoInputRef = useRef<HTMLInputElement | null>(null)
  // 必须用 state：它是渲染输出（input 的 accept），用 ref 改它不会重渲染，
  // 点「视频」后文件选择框仍然只列图片。
  // 两个 input 各固定一类 accept：用「一个 input + state 切 accept」会踩到
  // setState 异步 —— 点击发生在重渲染之前，选择框还是旧类型。
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [submitError, setSubmitError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  /** STAFF 发帖过敏感词即直接发布，提示语要说「已发布」而不是「等审核」。 */
  const [selfPublished, setSelfPublished] = useState(false)
  /** 创建成功但提交审核失败的草稿；有值时不再重复创建，避免生成重复草稿 */
  const [draftPostId, setDraftPostId] = useState('')
  /**
   * 从「我的帖子」点「编辑」进来时带的帖子 id（2026-12-09 花蝉：「已发帖子在
   * 一天内允许修改」）。有值时这个页面不再是「发布新帖」，而是「改已有内容」：
   * 预填原内容、提交走 PATCH、成功回帖子详情而不是版块列表。
   */
  const [editingPostId, setEditingPostId] = useState('')
  const [prefilling, setPrefilling] = useState(false)
  // 2026-12-09 花蝉要的第二种入口：发帖时顺手带一个投票。
  // 留空表示这篇帖子不带投票；填了才在提交成功后建一张 DRAFT 投票挂上去。
  const [pollTitle, setPollTitle] = useState('')
  const [pollOptions, setPollOptions] = useState<string[]>(['', ''])
  const [pollOpen, setPollOpen] = useState(false)
  const [searchParams] = useSearchParams()
  const editTarget = searchParams.get('edit') ?? ''
  const { data, loading, error, run } = useRequest<unknown[]>()

  // 带着 ?edit=<postId> 进来：把原帖内容拉回来填进表单，否则作者只能对着空表单重打一遍。
  // 后端刚放开「作者可读自己的草稿/待审/待修改」，正是为了这一步。
  useEffect(() => {
    if (!editTarget || editTarget === editingPostId) return
    let alive = true
    setPrefilling(true)
    getPost(editTarget)
      .then((raw) => {
        if (!alive) return
        const view = (raw ?? {}) as {
          title?: unknown
          body?: unknown
          boardId?: unknown
          tags?: unknown
        }
        if (typeof view.title === 'string') setTitle(view.title)
        if (typeof view.body === 'string') setBody(view.body)
        if (typeof view.boardId === 'string') setBoardId(view.boardId)
        if (Array.isArray(view.tags)) setTags(view.tags.filter((t): t is string => typeof t === 'string'))
        setEditingPostId(editTarget)
      })
      .catch((e) => {
        // 拿不到原帖（被删、不属于自己、链接过期）就别装成能编辑，直接说清楚。
        if (alive) setSubmitError(e instanceof ApiError ? e.message : '没能读回这篇帖子，可能已被删除。')
      })
      .finally(() => {
        if (alive) setPrefilling(false)
      })
    return () => {
      alive = false
    }
  }, [editTarget, editingPostId])

  useEffect(() => {
    run(() => getBoards())
  }, [run])

  const boards = useMemo(
    () =>
      (data ?? [])
        .map(toBoard)
        .filter((board): board is CommunityBoard => board !== null),
    [data],
  )

  const selectedBoard = boards.find((board) => board.boardId === boardId)
  const boardTags = selectedBoard?.tags ?? []

  useEffect(() => {
    let alive = true
    getTopics()
      .then((items) => {
        if (alive) setTopics(items)
      })
      .catch(() => {
        // 话题榜拿不到不影响发帖，静默降级
      })
    return () => {
      alive = false
    }
  }, [])

  const clearError = (field: keyof FieldErrors) => {
    setFieldErrors((prev) => (prev[field] ? { ...prev, [field]: undefined } : prev))
  }

  const toggleTag = (tag: string) => {
    setTags((prev) => (prev.includes(tag) ? prev.filter((item) => item !== tag) : [...prev, tag]))
  }

  const validate = (): FieldErrors => {
    const errors: FieldErrors = {}
    if (!boardId) errors.boardId = '请选择要发布到的板块。'

    const trimmedTitle = title.trim()
    if (!trimmedTitle) errors.title = '请填写帖子标题。'
    else if (trimmedTitle.length < 2) errors.title = '标题至少需要 2 个字。'
    else if (trimmedTitle.length > TITLE_MAX) errors.title = `标题不能超过 ${TITLE_MAX} 个字。`

    const trimmedBody = body.trim()
    if (!trimmedBody) errors.body = '请填写帖子正文。'
    else if (trimmedBody.length > BODY_MAX) errors.body = `正文不能超过 ${BODY_MAX} 个字。`

    return errors
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (submitting) return

    const errors = validate()
    setFieldErrors(errors)
    setSubmitError('')
    if (Object.keys(errors).length > 0) return

    const retryingDraft = Boolean(draftPostId)
    let pollAttached = false
    let pollFailed = false
    setSubmitting(true)
    try {
      // 编辑模式：直接 PATCH 改内容，不走「创建 → 提交」两步。
      // 后端 updatePost 会自己重新过初筛：正常内容保持 APPROVED，
      // 改出可疑内容就打回待审，改出违规内容直接 400 不落地。
      if (editingPostId) {
        const bodyTopics = extractTopics(body)
        const mergedTags: string[] = []
        const seen = new Set<string>()
        for (const tag of [...tags, ...bodyTopics]) {
          const key = tag.trim().toLowerCase()
          if (!key || seen.has(key)) continue
          seen.add(key)
          mergedTags.push(tag.trim())
          if (mergedTags.length >= 8) break
        }
        const updated = (await updateMyPost(editingPostId, {
          title: title.trim(),
          body: body.trim(),
          tags: mergedTags,
          idempotencyKey: newIdempotencyKey(),
        })) as { status?: string } | null
        // 改完可能是「仍公开」也可能是「打回待审」，提示语必须分开说，
        // 一律说「已保存」会让作者在版块里找不到自己的帖子。
        const notice =
          updated?.status === 'PENDING_REVIEW'
            ? '已保存。改动里有需要人工确认的内容，这篇暂时回到审核队列，通过后会重新出现在版块里。'
            : '已保存。'
        navigate(ROUTES.POST.replace(':postId', editingPostId), { state: { notice } })
        return
      }

      let postId = draftPostId

      if (!postId) {
        // 正文里写的 #话题 自动并入帖子标签：手选的话题在前（优先保留），
        // 正文抽取的补在后面，去重后最多 8 个（后端 looseStringList 硬上限）。
        const bodyTopics = extractTopics(body)
        const mergedTags: string[] = []
        const seen = new Set<string>()
        for (const tag of [...tags, ...bodyTopics]) {
          const key = tag.trim().toLowerCase()
          if (!key || seen.has(key)) continue
          seen.add(key)
          mergedTags.push(tag.trim())
          if (mergedTags.length >= 8) break
        }
        const created = await createPost({
          boardId,
          type: 'DISCUSSION',
          title: title.trim(),
          body: body.trim(),
          tags: mergedTags,
          idempotencyKey: newIdempotencyKey(),
        })
        postId = readPostId(created) ?? ''
        setLastCreateResult(created as { skippedTopics?: string[] })
        if (postId) setDraftPostId(postId)
      }

      // 2026-12-09：发帖顺手带投票。必须等帖子建出来拿到 postId 之后再建 ——
      // 投票要挂在这张帖子上（后端 createOwnPoll 会校验归属）。
      // 建失败不能把已经发出去的帖子回滚：帖子是真发出去了，这里只提示投票没带上。
      if (postId && pollOpen) {
        const labels = pollOptions.map((item) => item.trim()).filter((item) => item !== '')
        if (pollTitle.trim() && labels.length >= 2) {
          try {
            await createPoll({
              postId,
              title: pollTitle.trim(),
              options: labels.map((label) => ({ label })),
              multipleChoice: false,
              minChoices: 1,
              maxChoices: 1,
              resultsVisibility: 'AFTER_VOTE',
              reason: '发帖时附带投票',
              idempotencyKey: newIdempotencyKey(),
            })
            pollAttached = true
          } catch {
            pollFailed = true
          }
        }
      }

      if (postId) {
        try {
          const submitted = await submitPost(postId)
          // 2026-12-09：发帖改成「机器初筛通过就直发」——普通用户和管理员同一套规则，
          // 只有存疑内容才进人工。提示语必须按后端回的 status 分开说，
          // 一律说「审核通过后会出现」会让直发的作者在列表里找不到、以为丢了。
          const status = (submitted as { status?: string } | null)?.status
          if (status === 'APPROVED') {
            setSelfPublished(true)
          }
        } catch {
          setSubmitError(
            retryingDraft
              ? '提交审核失败，请稍后重试。'
              : '帖子已保存为草稿，但提交审核失败。可点击「重新提交审核」重试。',
          )
          return
        }
      }

      const created = draftPostId ? null : (lastCreateResult as { skippedTopics?: string[] } | null)
      const skipped = created?.skippedTopics ?? []
      const baseNotice =
        skipped.length > 0
          ? `帖子已提交。话题 ${skipped.map((t) => `#${t}`).join('、')} 还没达到开设条件（需要连续三天每天发一帖），这次没有带上。`
          : selfPublished
            ? '帖子已发布。'
            : '帖子已提交，审核通过后会出现在版块列表中。'
      // 投票是跟着帖子建的，成没成都要说出来：建成了但投票还在 DRAFT，
      // 不说清楚作者会以为它已经能投了；建失败也得明说，别让人以为带了。
      const pollNotice = pollFailed
        ? '投票没有建成功，帖子本身不受影响，可以之后在投票页重新发起。'
        : pollAttached
          ? '投票已建好，等管理员开放后就能投。'
          : ''
      const notice = pollNotice ? `${baseNotice}${pollNotice}` : baseNotice
      navigate(ROUTES.BOARD.replace(':boardId', boardId), { state: { notice } })
    } catch (e) {
      const message =
        e instanceof ApiError && (e.code === 41000 || e.code === 41001)
          ? '请先登录后再发帖。'
          : e instanceof ApiError && e.code === 40001
            ? '提交内容不符合要求，请检查标题与正文的长度。'
            : e instanceof ApiError && e.code === 42902
              // 2026-12-09 起同一人 10 秒内只能发一帖。后端把「还要等几秒」写在
              // message 里，直接用 —— 自己拼一句「稍后再试」等于让用户猜等多久。
              ? e.message
              : e instanceof Error
                ? e.message
                : '发布失败，请稍后重试。'
      setSubmitError(message)
    } finally {
      setSubmitting(false)
    }
  }

  /** 打开文件选择框。accept 不同，所以分两次点，用 ref 记住这次要传哪类。 */
  const pickMedia = (kind: 'IMAGE' | 'VIDEO') => {
    setUploadError('')
    if (kind === 'VIDEO') {
      videoInputRef.current?.click()
    } else {
      fileInputRef.current?.click()
    }
  }

  /**
   * 选完文件就传，成功后把 `![](url)` 追加到正文末尾。
   *
   * <p>不插到光标处：textarea 的 selectionStart 在 React 受控组件里
   * 会随重渲染漂移，插错位置的代价比「插到末尾、作者自己挪」大得多。
   */
  const onMediaPicked = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    // 直接问「刚才是哪个 input 被点」，不用 state —— setState 是异步的，
    // 在事件回调里读它可能还是上一轮的值。
    const kind: 'IMAGE' | 'VIDEO' = (event.target.getAttribute('accept') ?? '').startsWith('video')
      ? 'VIDEO'
      : 'IMAGE'
    event.target.value = ''
    if (!file) return
    setUploading(kind)
    setUploadError('')
    try {
      const media = await uploadCommunityMedia(file)
      setBody((prev) => {
        const glue = prev.length === 0 || prev.endsWith('\n') ? '' : '\n'
        return `${prev}${glue}![](${media.url})\n`
      })
    } catch (error) {
      setUploadError(error instanceof ApiError ? error.message : '上传失败，请稍后再试。')
    } finally {
      setUploading(null)
    }
  }

  return (
    <PageLayout variant="account">
      <InkBanner
        title={editingPostId || editTarget ? '编辑帖子' : '发布新帖'}
        seal={editingPostId || editTarget ? '改' : '帖'}
        subtitle={
          editingPostId || editTarget
            ? '帖子发布后 24 小时内可以修改。改动会重新过一遍检查：正常内容照常公开，有存疑的会暂时回到审核队列。'
            : '分享想法、提出问题或展示作品。'
        }
      />

      {prefilling && <LoadingState text="正在读取原帖内容" />}

      <form onSubmit={handleSubmit} className="max-w-3xl flex flex-col gap-4" noValidate>
        {draftPostId && (
          <div className="border border-ochre/50 bg-ochre/10 px-3 py-2 text-sm text-text-secondary">
            帖子已保存为草稿。修改内容请到「我的帖子」编辑，此处可直接重新提交审核。
          </div>
        )}

        {submitError && (
          <div className="bg-cinnabar/20 border border-cinnabar p-2 text-sm text-cinnabar">
            {submitError}
          </div>
        )}

        <div className="panel-glass p-4 flex flex-col gap-4">
          <FormField label="板块" error={fieldErrors.boardId}>
            <select
              value={boardId}
              onChange={(event) => {
                setBoardId(event.target.value)
                setTags([])
                clearError('boardId')
              }}
              aria-label="板块"
              className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-2 text-sm outline-none focus:border-indigo w-full"
              disabled={loading || Boolean(draftPostId) || Boolean(editingPostId)}
            >
              <option value="">选择板块</option>
              {boards.map((board) => (
                <option key={board.boardId} value={board.boardId}>
                  {board.name}
                </option>
              ))}
            </select>
          </FormField>

          {loading && <LoadingState text="正在加载板块" />}
          {!loading && error && <span className="text-xs text-cinnabar">板块加载失败，请刷新页面重试。</span>}
          {!loading && !error && boards.length === 0 && (
            <span className="text-xs text-text-muted">当前没有可发帖的板块。</span>
          )}

          <FormField label="标题" error={fieldErrors.title}>
            <input
              type="text"
              value={title}
              onChange={(event) => {
                setTitle(event.target.value)
                clearError('title')
              }}
              placeholder="请输入帖子标题"
              aria-label="帖子标题"
              maxLength={TITLE_MAX}
              disabled={Boolean(draftPostId)}
              className="bg-surface-dark border border-ink-600 text-text-primary px-3 py-2 text-sm outline-none focus:border-indigo w-full"
            />
            <span className="text-xs text-text-muted self-end">
              {title.length} / {TITLE_MAX}
            </span>
          </FormField>

          {boardTags.length > 0 && !draftPostId && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-text-muted font-display uppercase tracking-wider">标签</span>
              <div className="flex flex-wrap gap-2 mt-1">
                {boardTags.map((tag) => (
                  <TagChip
                    key={tag}
                    label={tag}
                    active={tags.includes(tag)}
                    onClick={() => toggleTag(tag)}
                  />
                ))}
              </div>
            </div>
          )}

          {topics.length > 0 && !draftPostId && (
            <div className="flex flex-col gap-1">
              <span className="text-xs text-text-muted font-display uppercase tracking-wider">全站话题</span>
              <div className="flex flex-wrap gap-2 mt-1">
                {topics.map((topic) => (
                  <TagChip
                    key={topic.tag}
                    label={`#${topic.tag}`}
                    active={tags.includes(topic.tag)}
                    onClick={() => toggleTag(topic.tag)}
                  />
                ))}
              </div>
              <span className="text-xs text-text-muted">
                {canOpenTopicFreely
                  ? '话题来自帖子标签。你有管理权限，可以直接开新话题，不用等活跃度门槛。'
                  : '话题来自大家的帖子标签。新话题需要连续三天每天发一帖才能开设。'}
              </span>
            </div>
          )}

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <span className="text-xs text-text-muted font-display uppercase tracking-wider">正文</span>
              <div className="flex items-center gap-1" role="group" aria-label="正文视图">
                <button
                  type="button"
                  onClick={() => setMode('edit')}
                  aria-pressed={mode === 'edit'}
                  className={`text-xs px-3 py-1 border transition-colors ${
                    mode === 'edit'
                      ? 'border-indigo text-indigo bg-indigo/15'
                      : 'border-rim text-text-muted hover:text-text-secondary'
                  }`}
                >
                  编辑
                </button>
                <button
                  type="button"
                  onClick={() => setMode('preview')}
                  aria-pressed={mode === 'preview'}
                  className={`text-xs px-3 py-1 border transition-colors ${
                    mode === 'preview'
                      ? 'border-indigo text-indigo bg-indigo/15'
                      : 'border-rim text-text-muted hover:text-text-secondary'
                  }`}
                >
                  预览
                </button>
              </div>
            </div>

            {mode === 'edit' ? (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/gif,image/webp"
                    className="hidden"
                    onChange={(event) => void onMediaPicked(event)}
                  />
                  <input
                    ref={videoInputRef}
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(event) => void onMediaPicked(event)}
                  />
                  <button
                    type="button"
                    onClick={() => pickMedia('IMAGE')}
                    disabled={Boolean(uploading) || Boolean(draftPostId)}
                    className="inline-flex items-center gap-1.5 border border-rim px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-ochre hover:text-ochre disabled:opacity-40"
                  >
                    <ImagePlus size={13} />
                    图片
                  </button>
                  <button
                    type="button"
                    onClick={() => pickMedia('VIDEO')}
                    disabled={Boolean(uploading) || Boolean(draftPostId)}
                    className="inline-flex items-center gap-1.5 border border-rim px-2.5 py-1 text-xs text-text-secondary transition-colors hover:border-ochre hover:text-ochre disabled:opacity-40"
                  >
                    <Video size={13} />
                    视频
                  </button>
                  {uploading && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-text-muted">
                      <Loader2 size={13} className="animate-spin" />
                      正在上传{uploading === 'VIDEO' ? '视频' : '图片'}…
                    </span>
                  )}
                  <span className="text-xs text-text-muted">图片 5 MB 内，视频每天最多 200 MB</span>
                </div>
                {uploadError && <span className="text-xs text-cinnabar">{uploadError}</span>}
                <TopicHighlightTextarea
                  value={body}
                  onChange={(next) => {
                    setBody(next)
                    clearError('body')
                  }}
                  placeholder="支持 Markdown 格式，正文里写 #话题 会自动生成话题。"
                  ariaLabel="帖子正文"
                  rows={14}
                  maxLength={BODY_MAX}
                  disabled={Boolean(draftPostId)}
                />
                <span className="text-xs text-text-muted self-end">
                  {body.length} / {BODY_MAX}
                </span>
              </>
            ) : (
              <MarkdownPreview title={title} body={body} />
            )}

            {fieldErrors.body && <span className="text-xs text-cinnabar">{fieldErrors.body}</span>}
          </div>

          {/* 2026-12-09：发帖顺带投票（第二种入口：也能在 /community/polls/new 单独发起）。
              默认收起 —— 多数帖子不带投票，展开会挤掉正文。 */}
          {!editingPostId && !draftPostId && (
            <div className="flex flex-col gap-2 rounded-lg border border-rim px-3 py-3">
              <button
                type="button"
                onClick={() => setPollOpen((open) => !open)}
                className="flex w-fit items-center gap-1.5 text-xs text-text-secondary transition-colors duration-200 hover:text-ochre"
              >
                <span>{pollOpen ? '−' : '+'}</span>
                {pollOpen ? '不附带投票了' : '给这篇帖子附带一个投票'}
              </button>

              {pollOpen && (
                <div className="flex flex-col gap-2">
                  <input
                    value={pollTitle}
                    onChange={(event) => setPollTitle(event.target.value)}
                    maxLength={80}
                    placeholder="投票标题，例如：下个版本先做哪个玩法"
                    className="rounded-lg border border-rim bg-surface px-3 py-2 text-sm text-text-primary outline-none transition-colors duration-200 focus:border-indigo"
                  />
                  {pollOptions.map((option, index) => (
                    <input
                      key={index}
                      value={option}
                      onChange={(event) =>
                        setPollOptions((prev) => prev.map((item, i) => (i === index ? event.target.value : item)))
                      }
                      maxLength={80}
                      placeholder={`选项 ${index + 1}`}
                      className="rounded-lg border border-rim bg-surface px-3 py-2 text-sm text-text-primary outline-none transition-colors duration-200 focus:border-indigo"
                    />
                  ))}
                  {pollOptions.length < 10 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions((prev) => [...prev, ''])}
                      className="w-fit text-xs text-text-muted transition-colors duration-200 hover:text-ochre"
                    >
                      + 加一个选项
                    </button>
                  )}
                  <span className="text-[11px] text-text-muted">
                    投票建好后是草稿状态，管理员开放后才对外。标题与至少两个选项都填了才会建。
                  </span>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="btn-ink text-sm inline-flex items-center gap-2 self-start"
          >
            <Send size={14} />
            {submitting
              ? '提交中...'
              : editingPostId
                ? '保存修改'
                : draftPostId
                  ? '重新提交审核'
                  : '发布'}
          </button>
        </div>
      </form>
    </PageLayout>
  )
}
