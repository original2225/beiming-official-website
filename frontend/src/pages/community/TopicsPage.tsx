/**
 * 话题广场 — /community/topics
 *
 * 话题不是被谁「批准」出来的：任何帖子带上的 #标签，只要够得上开设门槛，
 * 就自然成为一个话题。所以这里只读 `GET /community/topics` 的聚合结果，
 * 不提供「新建话题」按钮——开话题只能通过发帖。
 *
 * 开设门槛按角色分两档：普通用户要连续三天每天发一帖，HELPER/ADMIN/OWNER
 * 不受限（后端 `filterTopicsByStreak` 里的 `canOpenTopicFreely`）。
 *
 * 2026-12-06：后端补了真分页（page/pageSize/keyword/sort），`total` 是全站去重后的标签总数。
 * 以前是 `.limit(50)` 写死、前端只能拿 50 条自己筛，现在搜索与排序都交给后端。
 */

import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Hash } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { Pagination } from '../../components/data-display/Pagination'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { getTopicPage, type TopicView } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'
import type { PageResult } from '../../types/api'

const PAGE_SIZE = 30

/** 后端 sort 白名单：话题榜只有这两种排序有意义。 */
type TopicSort = 'postCount_desc' | 'tag_asc'

export function TopicsPage() {
  const { data, loading, error, run } = useRequest<PageResult<TopicView>>()
  const [page, setPage] = useState(1)
  const [input, setInput] = useState('')
  const [keyword, setKeyword] = useState('')
  const [sort, setSort] = useState<TopicSort>('postCount_desc')

  useEffect(() => {
    run(() => getTopicPage({
      page,
      pageSize: PAGE_SIZE,
      keyword: keyword || undefined,
      sort,
    }) as unknown as Promise<PageResult<TopicView>>)
  }, [run, page, keyword, sort])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    const next = input.trim()
    if (next === keyword) return
    setKeyword(next)
    // 检索条件变了必须回第一页，否则页码留在旧值会直接越界
    setPage(1)
  }

  const topics = data?.items ?? []
  const total = data?.total ?? 0
  const clearSearch = () => {
    setInput('')
    setKeyword('')
    setPage(1)
  }

  return (
    <PageLayout variant="public">
      <InkBanner
        title="话题"
        seal="题"
        subtitle="话题由帖子的标签自然汇聚而成，按被使用的次数排序。"
      />

      {loading && <LoadingState text="正在整理话题" />}

      {!loading && error && (
        <ErrorState
          message="话题暂时取不到，请稍后再试。"
          onRetry={() => run(() => getTopicPage({
            page,
            pageSize: PAGE_SIZE,
            keyword: keyword || undefined,
            sort,
          }) as unknown as Promise<PageResult<TopicView>>)}
        />
      )}

      {!loading && !error && (
        <form role="search" onSubmit={submit} className="mb-4 flex flex-wrap items-center gap-2">
          <input
            className="min-w-[12rem] flex-1 border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo/60"
            placeholder="按名称找话题"
            aria-label="按名称找话题"
            value={input}
            onChange={(event) => setInput(event.target.value)}
          />
          <button type="submit" className="btn-ink px-4 py-1.5 text-xs">检索</button>
          <button
            type="button"
            className={`border px-3 py-1.5 text-xs ${
              sort === 'postCount_desc' ? 'border-ochre bg-ochre/10 text-ochre' : 'border-rim text-text-muted'
            }`}
            onClick={() => { setSort('postCount_desc'); setPage(1) }}
          >
            按帖子数
          </button>
          <button
            type="button"
            className={`border px-3 py-1.5 text-xs ${
              sort === 'tag_asc' ? 'border-ochre bg-ochre/10 text-ochre' : 'border-rim text-text-muted'
            }`}
            onClick={() => { setSort('tag_asc'); setPage(1) }}
          >
            按名称
          </button>
        </form>
      )}

      {!loading && !error && total > 0 && (
        <p className="mb-4 text-xs text-text-muted">
          共 {total} 个话题 · 第 {page} / {Math.max(1, Math.ceil(total / PAGE_SIZE))} 页
          {keyword && <> · 检索「{keyword}」</>}
        </p>
      )}

      {!loading && !error && topics.length === 0 && keyword !== '' && (
        <EmptyState
          title="没有匹配的话题"
          text="换一个关键词，或清空搜索看全部。"
          action={
            <button className="btn-ink-ghost text-xs" onClick={clearSearch}>
              清空搜索
            </button>
          }
        />
      )}

      {!loading && !error && topics.length === 0 && keyword === '' && (
        <EmptyState
          title="还没有话题"
          text="发帖时带上标签，第一个话题就会出现在这里。"
          action={
            <Link to={ROUTES.NEW_POST} className="btn-ink text-xs">
              去发帖
            </Link>
          }
        />
      )}

      {!loading && !error && topics.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {topics.map((topic) => (
            <Link
              key={topic.tag}
              to={ROUTES.TOPIC.replace(':tag', encodeURIComponent(topic.tag))}
              className="panel-glass p-4 flex flex-col gap-2 hover:border-ochre transition-colors"
            >
              <span className="inline-flex items-center gap-1 font-display text-base text-ink-100">
                <Hash size={14} className="text-ochre" />
                {topic.tag}
              </span>
              <span className="text-xs text-text-muted">{topic.postCount} 篇帖子</span>
            </Link>
          ))}
        </div>
      )}

      {!loading && !error && total > PAGE_SIZE && (
        <Pagination page={page} pageSize={PAGE_SIZE} total={total} onChange={setPage} />
      )}
    </PageLayout>
  )
}
