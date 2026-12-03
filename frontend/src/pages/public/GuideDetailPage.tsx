/** 指南详情页 */
import { useEffect, useState } from 'react'
import { useParams, useLocation, Link } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { useRequest } from '../../hooks/useRequest'
import { useAuth } from '../../hooks/useAuth'
import { describeApiError } from '../../api/errorMessages'
import { ApiError } from '../../types/api'
import { getGuideDetail } from '../../api/modules/public'
import { submitGuideFeedback } from '../../api/modules/guideAdmin'
import { ROUTES } from '../../constants/routes'
import type { GuideDetailView } from '../../types/view-models'

const FEEDBACK_TYPES = [
  { value: 'OUTDATED', label: '内容过时' },
  { value: 'BROKEN_LINK', label: '链接失效' },
  { value: 'UNCLEAR_STEP', label: '步骤不清楚' },
  { value: 'WRONG_COMMAND', label: '命令写错' },
  { value: 'OTHER', label: '其他' },
]

function describeError(error: unknown): string {
  if (error instanceof ApiError) return describeApiError(error.code, error.message)
  return '提交失败，请稍后重试。'
}

/**
 * 「提修正建议」区块 —— 相当于给这份文档提个 PR。
 *
 * 两种提法：
 * - 说一句哪里不对（message），管理员知道要改什么；
 * - 直接把改好的正文贴上来（suggestedBody），管理员在后台并排看原文与稿子，
 *   采纳时一次应用成新版本。
 *
 * 无论哪种都不直接改正文：正文的改动要走版本、留审计、7 天内可撤回，
 * 这个权力只在管理员手上。未登录时只提示，不摆一个点了会 401 的表单。
 */
function GuideFeedbackSection({ guideId, currentBody }: { guideId: string; currentBody: string }) {
  const { isAuthenticated } = useAuth()
  const [type, setType] = useState('OUTDATED')
  const [message, setMessage] = useState('')
  const [anchor, setAnchor] = useState('')
  const [suggestedBody, setSuggestedBody] = useState('')
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!isAuthenticated) {
    return (
      <p className="mt-10 text-xs text-text-muted">
        登录后可以给这篇指南提修正建议。
      </p>
    )
  }

  if (done) {
    return (
      <div className="panel-ink mt-10 p-4">
        <p className="text-sm text-jade">已提交。管理员处理完会通知你。</p>
      </div>
    )
  }

  const submit = async () => {
    const bodyText = suggestedBody.trim()
    if (!bodyText && !message.trim()) {
      setError('写一句哪里不对，或者直接把改好的正文贴上来。')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await submitGuideFeedback(guideId, {
        type,
        message: message.trim() || (bodyText ? '提交了修改稿' : ''),
        anchor: anchor.trim() || undefined,
        suggestedBody: bodyText || undefined,
      })
      setDone(true)
    } catch (err) {
      setError(describeError(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel-ink mt-10 p-4">
      <h2 className="font-display text-base text-indigo mb-1">这篇有错？提个修正建议</h2>
      <p className="text-xs text-text-muted mb-3">
        提交后进入后台待办，管理员处理完会通知你。它不是直接改正文 —— 正文只有管理员能编辑。
        {!editing && (
          <button
            className="ml-2 text-ochre hover:text-indigo underline decoration-dotted"
            onClick={() => {
              setSuggestedBody(currentBody)
              setEditing(true)
            }}
          >
            直接改一版提上来
          </button>
        )}
      </p>
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap gap-2">
          <select
            className="border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
            value={type}
            onChange={(event) => setType(event.target.value)}
          >
            {FEEDBACK_TYPES.map((option) => (
              <option key={option.value} value={option.value}>{option.label}</option>
            ))}
          </select>
          <input
            className="min-w-[12rem] flex-1 border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
            placeholder="哪一节？（可选，例如：安装JAVA）"
            value={anchor}
            onChange={(event) => setAnchor(event.target.value)}
          />
        </div>
        <textarea
          className="min-h-[5rem] border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
          placeholder="哪里不对、应该是什么样"
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
        {editing && (
          <div>
            <div className="flex items-baseline justify-between mb-1">
              <p className="text-xs text-text-muted">
                下面是整篇正文，改完提交即是修改稿，管理员会拿它和当前版本对比。
              </p>
              <button
                className="text-xs text-text-muted hover:text-oxblood"
                onClick={() => { setEditing(false); setSuggestedBody('') }}
              >
                收起
              </button>
            </div>
            <textarea
              className="min-h-[24rem] w-full border border-rim bg-transparent px-3 py-2 font-mono text-xs text-text-primary outline-none"
              value={suggestedBody}
              onChange={(event) => setSuggestedBody(event.target.value)}
              spellCheck={false}
            />
            <p className="mt-1 text-xs text-text-muted">
              {suggestedBody.length} 字符
            </p>
          </div>
        )}
        {error && <p className="text-sm text-oxblood">{error}</p>}
        <div>
          <button
            className="border border-ochre bg-ochre/10 px-4 py-2 text-sm text-ochre hover:bg-ochre/20 disabled:opacity-50"
            disabled={busy}
            onClick={() => void submit()}
          >
            {busy ? '提交中…' : suggestedBody.trim() ? '提交修改稿' : '提交建议'}
          </button>
        </div>
      </div>
    </div>
  )
}

export function GuideDetailPage() {
  const { id } = useParams<{ id: string }>()
  const location = useLocation()
  /**
   * 从列表点进来时，标题已经随 state 传过来了 —— 新页面一挂载就能拿到。
   * 共享元素过渡就是靠这个：如果等接口回来再渲染标题，
   * startViewTransition 拍新快照时标题还不存在，过渡会退化成整页淡入。
   */
  const initialTitle = (location.state as { title?: string } | null)?.title
  const { data, loading, error, run } = useRequest<GuideDetailView>()

  useEffect(() => { if (id) run(() => getGuideDetail(id)) }, [run, id])

  const body = data?.body || data?.content || ''

  return (
    <PageLayout variant="public">
      <Link to={ROUTES.GUIDES} className="text-xs text-ochre hover:text-indigo mb-4 inline-block">
        ← 返回指南
      </Link>

      {loading && <LoadingState />}

      {!loading && error && (
        <ErrorState
          message={
            error.code === 43900
              ? '这篇指南不存在，或还没有公开。'
              : error.code === 41000 || error.code === 41001
                ? '这篇指南需要登录后才能查看。'
                : error.code < 0
                  ? '网络异常，请检查连接后重试'
                  : describeApiError(error.code, error.message)
          }
          onRetry={() => id && run(() => getGuideDetail(id))}
        />
      )}

      {!loading && !error && (initialTitle || data?.title) && (
        <h1
          style={{ viewTransitionName: `guide-title-${id ?? 'unknown'}` }}
          className="font-display text-2xl text-indigo mb-2 flex items-center gap-2"
        >
          <Seal text="详" />
          {initialTitle ?? data?.title}
        </h1>
      )}

      {!loading && !error && data && (
        <div className="lg:grid lg:grid-cols-[1fr_200px] lg:gap-8">
          <article className="min-w-0">
            <InkStroke className="mb-3" />

            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-text-muted mb-4">
              {data.pinned && (
                <span className="px-1.5 py-0.5 border border-ochre/50 text-ochre">置顶</span>
              )}
              {data.category && <span>{data.category}</span>}
              {data.audience && <span>面向 {data.audience}</span>}
              {data.visibility && data.visibility !== 'PUBLIC' && (
                <span className="px-1.5 py-0.5 border border-rim text-ochre">
                  {data.visibility === 'AUTHENTICATED'
                    ? '需登录'
                    : data.visibility === 'MEMBER_ONLY'
                      ? '仅成员'
                      : data.visibility}
                </span>
              )}
              <span>更新于 <TimeDisplay iso={data.updatedAt} /></span>
              {data.verifiedAt && (
                <span>核对于 <TimeDisplay iso={data.verifiedAt} /></span>
              )}
              {data.maintainerName && <span>维护人 {data.maintainerName}</span>}
              {data.degraded && <span className="text-ochre">内容可能已过时</span>}
            </div>

            {data.summary && (
              <p className="mb-4 border-l-2 border-ochre/40 pl-3 text-sm text-text-secondary">
                {data.summary}
              </p>
            )}

            <div className="text-text-secondary text-sm leading-relaxed">
              {body ? <Prose text={body} /> : '暂无内容'}
            </div>

            {data.commandEntries.length > 0 && (
              <section className="mt-8">
                <h2 className="font-display text-base text-ochre mb-2">指令速查</h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-rim text-left text-[11px] text-text-muted">
                        <th className="py-2 pr-3 font-normal">指令</th>
                        <th className="py-2 pr-3 font-normal">用法</th>
                        <th className="py-2 font-normal">权限</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.commandEntries.map((entry) => (
                        <tr key={entry.command} className="border-b border-rim/50">
                          <td className="py-2 pr-3 font-mono text-xs text-text-primary">{entry.command}</td>
                          <td className="py-2 pr-3 text-text-secondary">{entry.usage ?? '—'}</td>
                          <td className="py-2 text-text-muted text-xs">{entry.permissionHint ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            )}

            {data.tags?.length ? (
              <div className="mt-6 flex flex-wrap gap-2">
                {data.tags.map((tag) => (
                  <span key={tag} className="px-2 py-0.5 border border-rim text-[10px] text-text-muted">
                    {tag}
                  </span>
                ))}
              </div>
            ) : null}

            <GuideFeedbackSection guideId={id ?? ''} currentBody={body} />
          </article>

          {data.toc.length > 0 && (
            <aside className="hidden lg:block">
              <div className="sticky top-24 border-l border-rim pl-4">
                <p className="text-[11px] text-text-muted mb-2">本篇章节</p>
                <ul className="space-y-1.5">
                  {data.toc.map((item, index) => {
                    // anchor 是后端算出来的标题原文，Prose 给 <h2>/<h3> 加的 id 也是同一份文本
                    const anchor = item.anchor || item.title
                    return (
                      <li
                        key={`${item.title}-${index}`}
                        className={`text-xs text-text-secondary ${item.level && item.level > 2 ? 'pl-3' : ''}`}
                      >
                        <a href={`#${anchor}`} className="transition-colors hover:text-ochre">
                          {item.title}
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </aside>
          )}
        </div>
      )}
    </PageLayout>
  )
}
