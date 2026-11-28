/** 更新日志详情页 */
import { useEffect } from 'react'
import { useParams, Link } from 'react-router-dom'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { useRequest } from '../../hooks/useRequest'
import { getChangelogRelease } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'

/** 后端返回的结构（只取页面要用的字段，避免为未知字段写死类型） */
interface ChangelogReleaseDetail {
  releaseId: string
  versionName?: string
  title: string
  summary?: string
  body?: string
  type?: string
  impactLevel?: string
  releasedAt?: string
  effectiveAt?: string
  minecraftVersion?: string
  groups?: Array<{
    type?: string
    title?: string
    description?: string
    items?: Array<{ title?: string; description?: string; severity?: string; component?: string }>
  }>
  knownIssues?: string[]
  compatibilityNotes?: string[]
}

export function ChangelogDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { data, loading, error, run } = useRequest<ChangelogReleaseDetail>()

  useEffect(() => { if (id) run(() => getChangelogRelease(id) as Promise<ChangelogReleaseDetail>) }, [run, id])

  return (
    <PageLayout variant="public">
      <Link to={ROUTES.CHANGELOG} className="text-xs text-ochre hover:text-indigo mb-4 inline-block">← 返回更新日志</Link>
      {loading && <LoadingState />}
      {error && <ErrorState message="更新日志加载失败" />}
      {data && (
        <article>
          <h1 className="font-display text-2xl text-indigo mb-2 flex items-center gap-2">
            <Seal text="版" />
            {data.title}
          </h1>
          <InkStroke className="mb-4" />
          <div className="flex flex-wrap items-center gap-3 text-xs text-text-muted mb-4">
            {data.versionName && <span className="font-display text-ochre">{data.versionName}</span>}
            {data.type && <span>[{data.type}]</span>}
            {data.impactLevel && <span>影响 {data.impactLevel}</span>}
            {data.releasedAt && <span><TimeDisplay iso={data.releasedAt} /></span>}
          </div>
          {data.summary && <p className="text-sm text-text-secondary mb-4">{data.summary}</p>}
          {data.body && <div className="text-text-secondary text-sm leading-relaxed whitespace-pre-wrap">{data.body}</div>}
          {data.groups?.map((group, groupIndex) => (
            <section key={group.title ?? groupIndex} className="mt-6">
              <h2 className="font-display text-base text-indigo mb-2">{group.title ?? group.type ?? '变更'}</h2>
              {group.description && <p className="text-xs text-text-muted mb-2">{group.description}</p>}
              <ul className="space-y-1">
                {group.items?.map((item, itemIndex) => (
                  <li key={item.title ?? itemIndex} className="panel-ink p-2 text-sm">
                    <span className="text-text-primary">{item.title}</span>
                    {item.component && <span className="text-xs text-text-muted ml-2">[{item.component}]</span>}
                    {item.description && <p className="text-xs text-text-muted mt-1">{item.description}</p>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {!!data.knownIssues?.length && (
            <section className="mt-6">
              <h2 className="font-display text-base text-cinnabar mb-2">已知问题</h2>
              <ul className="text-sm text-text-secondary list-disc pl-5 space-y-1">
                {data.knownIssues.map((issue) => <li key={issue}>{issue}</li>)}
              </ul>
            </section>
          )}
          {!!data.compatibilityNotes?.length && (
            <section className="mt-6">
              <h2 className="font-display text-base text-indigo mb-2">兼容说明</h2>
              <ul className="text-sm text-text-secondary list-disc pl-5 space-y-1">
                {data.compatibilityNotes.map((note) => <li key={note}>{note}</li>)}
              </ul>
            </section>
          )}
        </article>
      )}
    </PageLayout>
  )
}
