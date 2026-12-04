/** 更新日志详情页 —— 版本元信息 + 正文排版 + 变更分组 + 相邻版本 */
import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { BackNav } from '../../components/content/BackNav'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { TimeDisplay } from '../../components/data-display/TimeDisplay'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { AdjacentNav } from '../../components/content/navigation'
import { useRequest } from '../../hooks/useRequest'
import { getChangelogRelease, getChangelogReleases } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import { changelogTypeLabel, impactLabel } from '../../components/content/format'
import type { PageResult } from '../../types/api'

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

interface ReleaseBrief {
  releaseId: string
  versionName: string
  title: string
}

/** 分组类型是后端枚举（ADDED/CHANGED/...），直接显示英文对中文站点没有意义 */
const GROUP_LABELS: Record<string, string> = {
  ADDED: '新增',
  CHANGED: '变更',
  DEPRECATED: '弃用',
  REMOVED: '移除',
  FIXED: '修复',
  SECURITY: '安全',
  PERFORMANCE: '性能',
  KNOWN_ISSUE: '已知问题',
}

const SEVERITY_LABELS: Record<string, string> = {
  INFO: '提示',
  MINOR: '次要',
  MAJOR: '重要',
  BREAKING: '破坏性',
  SECURITY: '安全',
}

export function ChangelogDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [reloadKey, setReloadKey] = useState(0)
  const { data, loading, error, run } = useRequest<ChangelogReleaseDetail>()
  const { data: list, run: runList } = useRequest<PageResult<ReleaseBrief>>()

  useEffect(() => {
    if (id) run(() => getChangelogRelease(id) as Promise<ChangelogReleaseDetail>)
  }, [run, id, reloadKey])

  // 相邻版本没有独立接口：取同一排序（发布时间倒序）的列表再定位当前版本
  useEffect(() => {
    runList(() => getChangelogReleases({ page: 1, pageSize: 100 }) as Promise<PageResult<ReleaseBrief>>)
  }, [runList])

  const index = list?.items.findIndex((item) => item.releaseId === id) ?? -1
  const previous = index > 0 ? list?.items[index - 1] : undefined
  const next = index >= 0 && list ? list.items[index + 1] : undefined
  const hasBody = Boolean(data?.body)
  const hasGroups = Boolean(data?.groups?.length)

  return (
    <PageLayout variant="public">
      <article className="mx-auto max-w-3xl">
        <BackNav to={ROUTES.CHANGELOG} label="更新日志" />

        {loading && <LoadingState text="正在加载更新日志" />}
        {!loading && error && (
          <ErrorState
            message={
              error.code === 49300
                ? '这个版本不存在，或者还没有公开。'
                : error.code === 49130 || error.code === 49131 || error.code === 49132
                  ? '版本信息依赖的内容服务暂时不可用，请稍后再试。'
                  : error.code < 0
                    ? '网络异常，没能加载更新日志，请检查连接后重试。'
                    : `更新日志加载失败（错误码 ${error.code}）`
            }
            onRetry={() => setReloadKey((key) => key + 1)}
          />
        )}

        {data && (
          <>
            <header>
              <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl leading-snug text-indigo">
                <Seal text="版" />
                {data.versionName && <span className="text-ochre">{data.versionName}</span>}
                {data.title}
              </h1>
              <InkStroke className="my-5" />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-muted">
                {data.type && <span className="chip-ink">{changelogTypeLabel(data.type)}</span>}
                {data.impactLevel && <span>影响等级 {impactLabel(data.impactLevel)}</span>}
                {data.releasedAt && <span>发布于 <TimeDisplay iso={data.releasedAt} /></span>}
                {data.effectiveAt && <span>生效于 <TimeDisplay iso={data.effectiveAt} /></span>}
                {data.minecraftVersion && <span>适配 {data.minecraftVersion}</span>}
              </div>
            </header>

            {data.summary && (
              <p className="mt-8 border-l-2 border-indigo pl-4 text-sm leading-relaxed text-text-secondary">{data.summary}</p>
            )}

            {hasBody && (
              <div className="mt-8">
                <Prose text={data.body} />
              </div>
            )}

            {!!data.groups?.length && (
              <div className="mt-10 space-y-8">
                {data.groups.map((group, groupIndex) => (
                  <section key={group.title ?? group.type ?? groupIndex}>
                    <h2 className="font-display text-lg text-text-primary">
                      {group.title ?? (group.type ? GROUP_LABELS[group.type] ?? group.type : '变更')}
                    </h2>
                    {group.description && (
                      <p className="mt-2 text-sm leading-relaxed text-text-muted">{group.description}</p>
                    )}
                    {!!group.items?.length && (
                      <ul className="mt-3 space-y-2">
                        {group.items.map((item, itemIndex) => (
                          <li key={item.title ?? itemIndex} className="rounded-lg border border-rim p-3">
                            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                              <span className="text-sm text-text-primary">{item.title}</span>
                              {item.component && <span className="text-xs text-text-muted">[{item.component}]</span>}
                              {item.severity && (
                                <span className="ml-auto text-xs text-ochre">{SEVERITY_LABELS[item.severity] ?? item.severity}</span>
                              )}
                            </div>
                            {item.description && (
                              <p className="mt-1 text-xs leading-relaxed text-text-muted">{item.description}</p>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                ))}
              </div>
            )}

            {!!data.knownIssues?.length && (
              <section className="mt-10">
                <h2 className="font-display text-lg text-cinnabar">已知问题</h2>
                <ul className="mt-3 list-disc space-y-1 pl-6 text-sm leading-relaxed text-text-secondary">
                  {data.knownIssues.map((issue) => <li key={issue}>{issue}</li>)}
                </ul>
              </section>
            )}

            {!!data.compatibilityNotes?.length && (
              <section className="mt-10">
                <h2 className="font-display text-lg text-text-primary">兼容说明</h2>
                <ul className="mt-3 list-disc space-y-1 pl-6 text-sm leading-relaxed text-text-secondary">
                  {data.compatibilityNotes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              </section>
            )}

            {!hasBody && !hasGroups && !data.knownIssues?.length && !data.compatibilityNotes?.length && (
              <EmptyState title="暂无更新说明" text="这个版本还没有填写正文与变更明细。" />
            )}
          </>
        )}

        <AdjacentNav
          previous={previous && { to: `${ROUTES.CHANGELOG}/${previous.releaseId}`, title: `${previous.versionName} ${previous.title}` }}
          next={next && { to: `${ROUTES.CHANGELOG}/${next.releaseId}`, title: `${next.versionName} ${next.title}` }}
        />
      </article>
    </PageLayout>
  )
}
