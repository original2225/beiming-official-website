/**
 * 话题广场 — /community/topics
 *
 * 话题不是被谁「批准」出来的：任何帖子带上的 #标签，只要够得上开设门槛，
 * 就自然成为一个话题。所以这里只读 `GET /community/topics` 的聚合结果，
 * 不提供「新建话题」按钮——开话题只能通过发帖。
 *
 * 开设门槛按角色分两档：普通用户要连续三天每天发一帖，HELPER/ADMIN/OWNER
 * 不受限（后端 `filterTopicsByStreak` 里的 `canOpenTopicFreely`）。
 */

import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Hash } from 'lucide-react'
import { PageLayout } from '../../components/layout/PageLayout'
import { EmptyState } from '../../components/feedback/EmptyState'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { InkBanner } from '../../components/community/InkBanner'
import { useRequest } from '../../hooks/useRequest'
import { getTopics, type TopicView } from '../../api/modules/community'
import { ROUTES } from '../../constants/routes'

type TopicSort = 'count' | 'name'

export function TopicsPage() {
  const { data, loading, error, run } = useRequest<TopicView[]>()
  const [keyword, setKeyword] = useState('')
  const [sort, setSort] = useState<TopicSort>('count')

  useEffect(() => {
    run(getTopics)
  }, [run])

  const allTopics = data ?? []

  const topics = useMemo(() => {
    const needle = keyword.trim().toLowerCase()
    const filtered = needle
      ? allTopics.filter((topic) => topic.tag.toLowerCase().includes(needle))
      : allTopics
    return [...filtered].sort((a, b) =>
      sort === 'count'
        ? b.postCount - a.postCount || a.tag.localeCompare(b.tag)
        : a.tag.localeCompare(b.tag),
    )
  }, [allTopics, keyword, sort])

  return (
    <PageLayout variant="public">
      <InkBanner
        title="话题"
        seal="题"
        subtitle="话题由帖子的标签自然汇聚而成，按被使用的次数排序。"
      />

      {loading && <LoadingState text="正在整理话题" />}

      {!loading && error && <ErrorState message="话题暂时取不到，请稍后再试。" onRetry={() => run(getTopics)} />}

      {!loading && !error && allTopics.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <input
            className="min-w-[12rem] flex-1 border border-rim bg-transparent px-3 py-2 text-sm text-text-primary outline-none"
            placeholder="按名称找话题"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
          />
          <button
            className={`border px-3 py-1.5 text-xs ${
              sort === 'count' ? 'border-ochre bg-ochre/10 text-ochre' : 'border-rim text-text-muted'
            }`}
            onClick={() => setSort('count')}
          >
            按帖子数
          </button>
          <button
            className={`border px-3 py-1.5 text-xs ${
              sort === 'name' ? 'border-ochre bg-ochre/10 text-ochre' : 'border-rim text-text-muted'
            }`}
            onClick={() => setSort('name')}
          >
            按名称
          </button>
          <span className="text-xs text-text-muted">
            共 {allTopics.length} 个话题
            {keyword.trim() ? ` · 匹配 ${topics.length} 个` : ''}
          </span>
        </div>
      )}

      {!loading && !error && topics.length === 0 && keyword.trim() !== '' && (
        <EmptyState
          title="没有匹配的话题"
          text="换一个关键词，或清空搜索看全部。"
          action={
            <button className="btn-ink-ghost text-xs" onClick={() => setKeyword('')}>
              清空搜索
            </button>
          }
        />
      )}

      {!loading && !error && topics.length === 0 && keyword.trim() === '' && (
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

      {!loading && !error && allTopics.length >= 50 && (
        <p className="mt-4 text-xs text-text-muted">
          话题榜只统计被使用最多的 50 个；更多话题仍可从帖子里的标签进入。
        </p>
      )}
    </PageLayout>
  )
}
