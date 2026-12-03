/**
 * 官网公开页 API — content / server-status / resource / guide / material / activity / calendar / changelog / online-map 公开接口
 * 供 pages/public/ 引用
 */

import { get, post } from '../client'
import * as ep from '../endpoints'
import type { PageResult } from '../../types/api'
import type { ContentSummary, ServerStatusSummary, ResourceSummary, GuideSummary, MaterialSummary, ActivitySummary, CalendarEventSummary, ChangelogSummary, LineSummary, MemberSummary } from '../../types/domain'
import type { ActivityDetailView, ContentDetailView, GuideDetailView, ResourceDetailView } from '../../types/view-models'

type BackendCategory = string | { name?: unknown; title?: unknown } | null | undefined

type BackendLine = Partial<LineSummary> & {
  entryAddress?: unknown
  status?: unknown
  latencyMs?: unknown
}

type BackendServerOverview = Partial<ServerStatusSummary> & {
  overallStatus?: unknown
  onlinePlayers?: unknown
  lines?: BackendLine[]
}

type BackendVersion = {
  versionName?: unknown
  version?: unknown
  downloadCount?: unknown
  downloads?: unknown
  downloadUrl?: unknown
}

type BackendResource = Omit<Partial<ResourceSummary>, 'category'> & {
  category?: BackendCategory
  latestVersion?: BackendVersion | null
  downloadUrl?: unknown
}

type BackendGuide = Omit<Partial<GuideSummary>, 'category'> & {
  category?: BackendCategory
}

function categoryName(category: BackendCategory): string {
  if (typeof category === 'string') return category
  if (category && typeof category.name === 'string') return category.name
  if (category && typeof category.title === 'string') return category.title
  return ''
}

function numberOrZero(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function isOnlineStatus(value: unknown): boolean {
  return value === true || value === 'ONLINE' || value === 'AVAILABLE'
}

function mapLine(line: BackendLine): LineSummary {
  return {
    lineId: String(line.lineId ?? ''),
    name: String(line.name ?? ''),
    address: String(line.address ?? line.entryAddress ?? ''),
    latency: numberOrZero(line.latency ?? line.latencyMs),
    online: isOnlineStatus(line.online ?? line.status),
  }
}

function mapResource<T extends BackendResource>(resource: T): T & ResourceSummary {
  const latestVersion = resource.latestVersion
  return {
    ...resource,
    resourceId: String(resource.resourceId ?? ''),
    title: String(resource.title ?? ''),
    slug: String(resource.slug ?? ''),
    category: categoryName(resource.category),
    version: String(resource.version ?? latestVersion?.versionName ?? latestVersion?.version ?? ''),
    downloads: numberOrZero(resource.downloads ?? latestVersion?.downloadCount),
  }
}

function mapResourceDetail(resource: BackendResource): ResourceDetailView {
  const latestVersion = resource.latestVersion
  return {
    ...resource,
    title: String(resource.title ?? ''),
    category: categoryName(resource.category),
    version: String(resource.version ?? latestVersion?.versionName ?? latestVersion?.version ?? ''),
    downloadUrl: typeof resource.downloadUrl === 'string'
      ? resource.downloadUrl
      : typeof latestVersion?.downloadUrl === 'string'
        ? latestVersion.downloadUrl
        : undefined,
  }
}

function mapGuide<T extends BackendGuide>(guide: T): T & GuideSummary {
  return {
    ...guide,
    guideId: String(guide.guideId ?? ''),
    title: String(guide.title ?? ''),
    slug: String(guide.slug ?? ''),
    category: categoryName(guide.category),
    updatedAt: String(guide.updatedAt ?? ''),
  }
}

/** 后端成员项的 `group` 是成员组对象（含 name），`minecraftId` 才是游戏名。 */
type BackendMember = Partial<MemberSummary> & {
  group?: BackendCategory
  minecraftId?: unknown
  status?: unknown
  joinedAt?: unknown
}

function mapMember(member: BackendMember): MemberSummary {
  return {
    memberId: String(member.memberId ?? ''),
    displayName: String(member.displayName ?? ''),
    avatarUrl: typeof member.avatarUrl === 'string' && member.avatarUrl ? member.avatarUrl : undefined,
    minecraftName: typeof member.minecraftId === 'string' && member.minecraftId
      ? member.minecraftId
      : (typeof member.minecraftName === 'string' ? member.minecraftName : undefined),
    groupName: categoryName(member.group) || (typeof member.groupName === 'string' ? member.groupName : undefined),
    status: typeof member.status === 'string' ? member.status : undefined,
    joinedAt: typeof member.joinedAt === 'string' ? member.joinedAt : undefined,
    bio: typeof member.bio === 'string' ? member.bio : undefined,
    featuredWorkCount: numberOrZero(member.featuredWorkCount),
    milestoneCount: numberOrZero(member.milestoneCount),
  }
}

function mapPage<T, U>(page: PageResult<T>, mapper: (item: T) => U): PageResult<U> {
  return {
    ...page,
    items: page.items.map(mapper),
  }
}

/** 后端素材项：封面在 `coverAsset.publicAssetUrl`，作者在 `author.displayName`。 */
type BackendMaterial = Partial<MaterialSummary> & {
  coverAsset?: { publicAssetUrl?: unknown } | null
  category?: BackendCategory
  author?: { displayName?: unknown } | null
  license?: { licenseType?: unknown } | null
  status?: unknown
}

function mapMaterial(material: BackendMaterial): MaterialSummary {
  return {
    materialId: String(material.materialId ?? ''),
    title: String(material.title ?? ''),
    slug: String(material.slug ?? ''),
    featured: material.featured === true || material.status === 'FEATURED',
    authorName:
      typeof material.author?.displayName === 'string' ? material.author.displayName : '',
    coverUrl:
      typeof material.coverAsset?.publicAssetUrl === 'string'
        ? material.coverAsset.publicAssetUrl
        : typeof material.coverUrl === 'string'
          ? material.coverUrl
          : undefined,
    kind: typeof material.kind === 'string' ? material.kind : undefined,
    category: categoryName(material.category),
    summary: typeof material.summary === 'string' ? material.summary : undefined,
    tags: Array.isArray(material.tags)
      ? material.tags.filter((tag): tag is string => typeof tag === 'string')
      : [],
    licenseType:
      typeof material.license?.licenseType === 'string' ? material.license.licenseType : undefined,
    publishedAt: typeof material.publishedAt === 'string' ? material.publishedAt : undefined,
  }
}

// ── 内容 ──
export const getHome = () => get<unknown>(ep.content.home())
export const getContentItems = (params?: Record<string, string | number | boolean | undefined>) => get<PageResult<ContentSummary>>(ep.content.items(), { params })
export const getContentDetail = (contentId: string) => get<ContentDetailView>(ep.content.item(contentId))
export const getContentBySlug = (slug: string) => get<unknown>(ep.content.itemBySlug(slug))
export const getCategories = () => get<unknown>(ep.content.categories())

// ── 服务器状态 ──
export const getServerOverview = async () => {
  const overview = await get<BackendServerOverview>(ep.serverStatus.overview())
  return {
    online: isOnlineStatus(overview.online ?? overview.overallStatus),
    playerCount: numberOrZero(overview.playerCount ?? overview.onlinePlayers),
    maxPlayers: numberOrZero(overview.maxPlayers),
    version: String(overview.version ?? ''),
    motd: String(overview.motd ?? ''),
    lines: (overview.lines ?? []).map(mapLine),
  } satisfies ServerStatusSummary
}
export const getServerInstances = () => get<unknown>(ep.serverStatus.instances())
export const getServerLines = async () => (await get<PageResult<BackendLine>>(ep.serverStatus.lines())).items.map(mapLine)
export const getOutages = () => get<unknown>(ep.serverStatus.outages())

// ── 资源 ──
export const getResources = async (params?: Record<string, string | number | boolean | undefined>) => mapPage(await get<PageResult<BackendResource>>(ep.resource.list(), { params }), mapResource)
export const getResourceDetail = async (resourceId: string) => mapResourceDetail(await get<BackendResource>(ep.resource.detail(resourceId)))
export const getResourceBySlug = (slug: string) => get<unknown>(ep.resource.bySlug(slug))
export const getResourceCategories = () => get<unknown>(ep.resource.categories())

// ── 指南 ──
export const getGuideHome = () => get<unknown>(ep.guide.home())
export const getGuides = async (params?: Record<string, string | number | boolean | undefined>) => mapPage(await get<PageResult<BackendGuide>>(ep.guide.articles(), { params }), mapGuide)
export const getGuideDetail = async (guideId: string) => mapGuide(await get<BackendGuide>(ep.guide.article(guideId))) as GuideDetailView
export const getGuideBySlug = (slug: string) => get<unknown>(ep.guide.articleBySlug(slug))
export const getGuideCategories = () => get<unknown>(ep.guide.categories())
export const getGuideSearch = (q: string) => get<unknown>(ep.guide.search(), { params: { q } })
export const getCommands = () => get<unknown>(ep.guide.commands())
export const getExternalChannels = () => get<unknown>(ep.guide.externalChannels())
export const getRulesCurrent = () => get<unknown>(ep.guide.rulesCurrent())

// ── 素材 ──
export const getFeaturedMaterials = async () => {
  const page = await get<{ items?: BackendMaterial[] }>(ep.material.featured())
  return (page.items ?? []).map(mapMaterial)
}
export const getMaterials = async (params?: Record<string, string | number | boolean | undefined>) =>
  mapPage(await get<PageResult<BackendMaterial>>(ep.material.list(), { params }), mapMaterial)
export const getMaterialDetail = (materialId: string) => get<unknown>(ep.material.detail(materialId))
export const getMaterialCategories = async () => {
  const page = await get<{ items?: Array<{ categoryId?: unknown; name?: unknown }> }>(
    ep.material.categories(),
  )
  return (page.items ?? []).map((category) => ({
    categoryId: String(category.categoryId ?? ''),
    name: String(category.name ?? ''),
  }))
}

// ── 活动 ──
export const getActivities = (params?: Record<string, string | number | boolean | undefined>) => get<PageResult<ActivitySummary>>(ep.activity.events(), { params })
export const getActivityDetail = (activityIdOrSlug: string) => get<ActivityDetailView>(ep.activity.event(activityIdOrSlug))
export const getActivityResult = (activityId: string) => get<unknown>(ep.activity.result(activityId))
export const getActivityCalendarSummary = () => get<unknown>(ep.activity.calendarSummary())

// ── 日历 ──
export const getCalendarEvents = (params?: Record<string, string | number | boolean | undefined>) => get<PageResult<CalendarEventSummary>>(ep.calendar.events(), { params })
/**
 * 后端 `/calendar/month` 的必填参数是 `month=YYYY-MM`（YearMonth.parse），不是 year + month 两个数字。
 * 原先这里传 `{ year, month }`，后端收不到 month 直接 400 / 40001；改成传字符串月份后与契约一致。
 */
export const getCalendarMonth = (month: string) => get<unknown>(ep.calendar.month(), { params: { month } })
export const getCalendarUpcoming = () => get<unknown>(ep.calendar.upcoming())

// ── 更新日志 ──
export const getChangelogReleases = (params?: Record<string, string | number | boolean | undefined>) => get<PageResult<ChangelogSummary>>(ep.changelog.releases(), { params })
export const getChangelogRelease = (releaseIdOrSlug: string) => get<unknown>(ep.changelog.release(releaseIdOrSlug))
export const getChangelogLatest = () => get<unknown>(ep.changelog.latest())

// ── 在线地图 ──
export const getOnlineMapOverview = () => get<unknown>(ep.onlineMap.overview())
export const getOnlineMapEmbed = () => get<unknown>(ep.onlineMap.embed())

// ── 成员 ──
export const getMembers = async (params?: Record<string, string | number | boolean | undefined>) =>
  mapPage(await get<PageResult<BackendMember>>(ep.profile.members(), { params }), mapMember)
export const getMemberDetail = (memberId: string) => get<unknown>(ep.profile.member(memberId))

// ── 指南反馈 ──
export const submitGuideFeedback = (guideId: string, body: unknown) => post<unknown>(ep.guide.feedback(guideId), body)
