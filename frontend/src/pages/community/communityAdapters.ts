/**
 * 社区页面数据适配 — 后端公开响应 → 页面视图模型
 *
 * 为什么单独放在这里：`api/modules/community.ts` 声明的返回类型
 * （PostSummary / PostDetailView / CommentView）是早期按字段名猜的，
 * 与后端实际响应不一致 —— 后端帖子给的是 `author` 快照对象与 `commentCount`，
 * 没有 `authorName` / `comments`。页面若照类型直读，运行时全是 undefined，
 * 所以统一在这一层按后端真实字段归一化，页面只消费这里的结果。
 *
 * 后端字段来源：docs/api-reference.md「community 模块接口」与
 * CommunityModule 的 boardView / postView / commentView。
 */

/** 作者快照（后端 author 对象，未登录/已注销时也可能为空） */
export interface CommunityAuthor {
  userId?: string
  memberId?: string
  displayNameSnapshot?: string
  avatarUrlSnapshot?: string | null
  /** 后端给的是 staff / default，用于身份标记，不是角色权限 */
  memberGroupSnapshot?: string
}

/** 板块卡片视图；latestPostTitle 来自板块详情接口的 recentPosts，列表接口不返回 */
export interface CommunityBoard {
  boardId: string
  name: string
  description?: string
  postCount: number
  /** 板块最后活跃时间（发帖成功时由后端写入） */
  lastPostAt?: string
  tags: string[]
  /** 最新一帖标题与时间：2026-12-03 起列表接口直接返回，不必再逐板块请求详情 */
  latestPostTitle?: string
  latestPostAt?: string
}

/** 板块详情；比列表多 recentPosts 与 tags */
export interface CommunityBoardDetail extends CommunityBoard {
  recentPosts: CommunityPost[]
}

/** 帖子行/详情通用视图 */
export interface CommunityPost {
  postId: string
  boardId?: string
  type?: string
  title: string
  summary?: string
  body?: string
  status?: string
  tags: string[]
  author?: CommunityAuthor
  authorName: string
  commentCount: number
  likeCount: number
  /** 当前登录用户是否点过赞；游客恒为 false */
  likedByMe?: boolean
  viewCount: number
  /** 最后回复时间；无人回复时为空 */
  lastCommentAt?: string
  createdAt?: string
  /** 后端当前没有置顶字段，这里保留可选位，仅当响应显式带 pinned 时才为 true */
  pinned: boolean
}

/** 楼层视图；楼层号在页面按顺序生成，后端不返回 floorNo */
export interface CommunityComment {
  commentId: string
  body: string
  createdAt?: string
  author?: CommunityAuthor
  authorName: string
  likeCount: number
  isAcceptedAnswer: boolean
  /** 机器判定「可疑」的评论：已发出，等人工确认；只有作者本人可见 */
  pendingReview?: boolean
}

type Dict = Record<string, unknown>

function asDict(value: unknown): Dict {
  return typeof value === 'object' && value !== null ? (value as Dict) : {}
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() !== '' ? value : undefined
}

function asNumber(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.filter((item): item is string => typeof item === 'string' && item.trim() !== '')
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

export function toAuthor(value: unknown): CommunityAuthor | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const raw = asDict(value)
  const author: CommunityAuthor = {
    userId: asString(raw.userId),
    memberId: asString(raw.memberId),
    displayNameSnapshot: asString(raw.displayNameSnapshot),
    avatarUrlSnapshot: typeof raw.avatarUrlSnapshot === 'string' ? raw.avatarUrlSnapshot : null,
    memberGroupSnapshot: asString(raw.memberGroupSnapshot),
  }
  if (!author.displayNameSnapshot && !author.memberId && !author.userId) return undefined
  return author
}

/** 显示名兜底：后端快照缺失时不能让页面出现空白作者 */
export function authorName(author?: CommunityAuthor, legacyName?: unknown): string {
  return author?.displayNameSnapshot ?? asString(legacyName) ?? '未知用户'
}

/** 对外展示的成员标识：优先 memberId，其次 userId */
export function authorPublicId(author?: CommunityAuthor): string | undefined {
  return author?.memberId ?? author?.userId
}

/** 身份标记文案；只翻译后端已知的两个成员组，未知值原样显示 */
export function authorGroupLabel(author?: CommunityAuthor): string | undefined {
  const group = author?.memberGroupSnapshot
  if (!group) return undefined
  if (group === 'staff') return '站务'
  if (group === 'default') return '成员'
  return group
}

export function toBoard(value: unknown): CommunityBoard | null {
  const raw = asDict(value)
  const boardId = asString(raw.boardId)
  if (!boardId) return null
  return {
    boardId,
    name: asString(raw.name) ?? '未命名板块',
    description: asString(raw.description),
    postCount: asNumber(raw.postCount),
    lastPostAt: asString(raw.lastPostAt),
    // 列表接口现在直接带最新一帖（后端 boardView 一次遍历算出），
    // 前端不用再对每个板块补一次详情请求。
    latestPostTitle: asString(raw.latestPostTitle),
    latestPostAt: asString(raw.latestPostAt),
    tags: asStringList(raw.tags),
  }
}

export function toBoardDetail(value: unknown): CommunityBoardDetail | null {
  const board = toBoard(value)
  if (!board) return null
  const raw = asDict(value)
  const recentPosts = asArray(raw.recentPosts)
    .map(toPost)
    .filter((post): post is CommunityPost => post !== null)
  return {
    ...board,
    latestPostTitle: recentPosts[0]?.title,
    latestPostAt: recentPosts[0]?.createdAt,
    recentPosts,
  }
}

export function toPost(value: unknown): CommunityPost | null {
  const raw = asDict(value)
  const postId = asString(raw.postId)
  if (!postId) return null
  const author = toAuthor(raw.author)
  return {
    postId,
    boardId: asString(raw.boardId),
    type: asString(raw.type),
    title: asString(raw.title) ?? '无标题',
    summary: asString(raw.summary),
    body: asString(raw.body),
    status: asString(raw.status),
    tags: asStringList(raw.tags),
    author,
    authorName: authorName(author, raw.authorName),
    commentCount: asNumber(raw.commentCount),
    likeCount: asNumber(raw.likeCount),
    viewCount: asNumber(raw.viewCount),
    lastCommentAt: asString(raw.lastCommentAt),
    createdAt: asString(raw.createdAt),
    pinned: raw.pinned === true || raw.isPinned === true,
    // 2026-12-03：详情接口在用户已登录时会回传 likedByMe。游客没有这个字段，
    // 一律当 false —— 不能凭总数为 0/非 0 反推，那会把「别人赞过」误当成「我赞过」。
    likedByMe: raw.likedByMe === true,
  }
}

export function toComment(value: unknown): CommunityComment | null {
  const raw = asDict(value)
  const commentId = asString(raw.commentId)
  const body = asString(raw.body)
  if (!commentId || !body) return null
  const author = toAuthor(raw.author)
  return {
    commentId,
    body,
    createdAt: asString(raw.createdAt),
    author,
    authorName: authorName(author, raw.authorName),
    likeCount: asNumber(raw.likeCount),
    isAcceptedAnswer: raw.isAcceptedAnswer === true,
    // 只有作者本人拿得到自己的待审评论，其他人根本看不到这个字段。
    pendingReview: raw.pendingReview === true,
  }
}

/** 帖子类型中文标签；后端类型枚举固定，未知值不翻译 */
const POST_TYPE_LABELS: Record<string, string> = {
  DISCUSSION: '讨论',
  QUESTION: '问答',
  GUIDE: '攻略',
  SHOWCASE: '展示',
  SUGGESTION: '建议',
  ANNOUNCEMENT_DISCUSSION: '公告讨论',
  RESOURCE_DISCUSSION: '资源讨论',
}

export function postTypeLabel(type?: string): string | undefined {
  return type ? POST_TYPE_LABELS[type] : undefined
}
