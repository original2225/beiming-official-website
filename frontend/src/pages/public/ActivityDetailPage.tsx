/** 活动详情页 —— 面包屑 + 活动信息 + 正文排版 + 相邻活动 */
import { useEffect, useState } from 'react'
import { useParams, Link } from 'react-router-dom'
import { BackNav } from '../../components/content/BackNav'
import { PageLayout } from '../../components/layout/PageLayout'
import { LoadingState } from '../../components/feedback/LoadingState'
import { ErrorState } from '../../components/feedback/ErrorState'
import { EmptyState } from '../../components/feedback/EmptyState'
import { DetailPanel } from '../../components/data-display/DetailPanel'
import { Seal } from '../../components/common/Seal'
import { InkStroke } from '../../components/common/InkStroke'
import { Prose } from '../../components/content/Prose'
import { AdjacentNav } from '../../components/content/navigation'
import { useRequest } from '../../hooks/useRequest'
import { getActivities, getActivityDetail } from '../../api/modules/public'
import { ROUTES } from '../../constants/routes'
import {
  activityStatusLabel,
  formatMoment,
  formatRange,
  isRegistrationOpen,
  textOf,
} from '../../components/content/format'
import type { PageResult } from '../../types/api'

/** 后端活动视图：时间字段是 startAt / endAt，没有前端声明里的 startTime / endTime */
interface ActivityDetail {
  activityId?: string
  title: string
  summary?: string
  description?: string
  status?: string
  startAt?: string
  endAt?: string
  registrationOpenAt?: string
  registrationCloseAt?: string
  locationText?: string
  capacity?: number | null
  confirmedCount?: number
}

interface ActivityBrief {
  activityId: string
  title: string
}

/**
 * 详情接口的两种「不能看」在响应里是不同错误码：
 * · 49600 —— 活动不存在，或状态已不在公开可见集合里（下架/归档/删除），后端对两者返回同一个码，前端无法再细分；
 * · 41000/41001/41003 —— 未登录 / 会话失效 / token 格式错误。
 * 把这两种当成「加载失败」会让用户反复重试一个根本不会成功的请求。
 */
const ACTIVITY_NOT_FOUND = 49600
const AUTH_ERROR_CODES = [41000, 41001, 41003]

export function ActivityDetailPage() {
  const { id } = useParams<{ id: string }>()
  const [reloadKey, setReloadKey] = useState(0)
  const { data, loading, error, run } = useRequest<ActivityDetail>()
  const { data: list, run: runList } = useRequest<PageResult<ActivityBrief>>()

  useEffect(() => {
    if (id) run(() => getActivityDetail(id) as unknown as Promise<ActivityDetail>)
  }, [run, id, reloadKey])

  // 相邻活动：取同一列表（后端按创建时间排序）再定位当前条，没有独立接口
  useEffect(() => {
    runList(() => getActivities({ page: 1, pageSize: 100 }) as unknown as Promise<PageResult<ActivityBrief>>)
  }, [runList])

  const index = list?.items.findIndex((item) => item.activityId === id) ?? -1
  const previous = index > 0 ? list?.items[index - 1] : undefined
  const next = index >= 0 && list ? list.items[index + 1] : undefined
  const open = isRegistrationOpen(data?.registrationOpenAt, data?.registrationCloseAt)
  const body = data?.description ?? data?.summary ?? ''

  return (
    <PageLayout variant="public">
      <article className="mx-auto max-w-3xl">
        <BackNav to={ROUTES.ACTIVITIES} label="活动" />

        {loading && <LoadingState text="正在加载活动" />}

        {!loading && error && error.code === ACTIVITY_NOT_FOUND && (
          <EmptyState
            title="活动不存在或已下线"
            text="这个活动可能已经结束并下架，或者链接里的编号有误。可以回活动列表看看现在有哪些安排。"
            action={(
              <Link to={ROUTES.ACTIVITIES} className="btn-ink-ghost px-4 py-1.5 text-xs">
                查看全部活动
              </Link>
            )}
          />
        )}

        {!loading && error && AUTH_ERROR_CODES.includes(error.code) && (
          <EmptyState
            title="需要登录后才能查看"
            text="当前还没有登录，或登录状态已经失效。登录之后再回到这一页即可，不需要重新找链接。"
            action={(
              <Link to={ROUTES.LOGIN} className="btn-ink-ghost px-4 py-1.5 text-xs">
                去登录
              </Link>
            )}
          />
        )}

        {!loading && error && error.code !== ACTIVITY_NOT_FOUND && !AUTH_ERROR_CODES.includes(error.code) && (
          <ErrorState message="活动加载失败" onRetry={() => setReloadKey((key) => key + 1)} />
        )}

        {data && (
          <>
            <header>
              <h1 className="flex flex-wrap items-center gap-2 font-display text-2xl leading-snug text-indigo">
                <Seal text="动" />
                {data.title}
              </h1>
              <InkStroke className="my-5" />
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-text-muted">
                <span className="chip-ink">{activityStatusLabel(data.status)}</span>
                {open ? <span className="text-jade">报名开放中</span> : <span>报名已关闭</span>}
                {formatRange(data.startAt, data.endAt) && <span>{formatRange(data.startAt, data.endAt)}</span>}
                {textOf(data.locationText) && <span>{textOf(data.locationText)}</span>}
              </div>
            </header>

            <div className="mt-8">
              <DetailPanel fields={[
                { label: '开始时间', value: formatMoment(data.startAt) || '待定' },
                { label: '结束时间', value: formatMoment(data.endAt) || '待定' },
                { label: '报名开放', value: formatMoment(data.registrationOpenAt) || '未设置' },
                { label: '报名截止', value: formatMoment(data.registrationCloseAt) || '未设置' },
                { label: '活动地点', value: textOf(data.locationText) || '未填写' },
                {
                  label: '名额',
                  value: data.capacity == null ? '不限' : `${data.confirmedCount ?? 0} / ${data.capacity}`,
                },
              ]} />
            </div>

            <div className="mt-8">
              {body ? (
                <Prose text={body} />
              ) : (
                <EmptyState title="暂无活动说明" text="这个活动还没有填写详细介绍，报名信息以上方安排为准。" />
              )}
            </div>
          </>
        )}

        {/* 活动不存在时不该再给上一篇/下一篇，否则用户会顺着导航继续点进 404 */}
        {data && (
          <AdjacentNav
            previous={previous && { to: `${ROUTES.ACTIVITIES}/${previous.activityId}`, title: previous.title }}
            next={next && { to: `${ROUTES.ACTIVITIES}/${next.activityId}`, title: next.title }}
          />
        )}
      </article>
    </PageLayout>
  )
}
