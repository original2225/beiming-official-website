import { request } from '../client'

const V1 = '/api/v1'

/** 搜索结果里的一条。payload 由后端决定，前端只读自己用得到的字段。 */
export interface SearchHit {
  id?: string
  kind?: string
  title?: string
  summary?: string
  url?: string
  score?: number
  // content
  type?: string
  slug?: string
  categoryName?: string
  // post
  boardId?: string
  boardName?: string
  tags?: string[]
}

/** 一组同类型的结果。scope 目前是 content / post，接活动与更新日志后会有 activity / changelog。 */
export interface SearchGroup {
  scope: string
  items: SearchHit[]
}

export interface SiteSearchResult {
  keyword: string
  total: number
  groups: SearchGroup[]
  /** 「猜你想搜」：一条都没命中时后端才给，词表来自索引里真实存在的词。 */
  suggestions?: string[]
}

/**
 * 全站搜索：一次查完内容、帖子（后续含活动、更新日志），按类型分组返回。
 *
 * <p>和以前的 `getContentItems({keyword})` + `getPosts({keyword})` 两路并发比：
 * 那边是后端各自子串匹配、一次只搜一类，还搜不到拼音；这里是 Lucene 单双字 + 拼音索引。
 */
export function searchSite(keyword: string, limit = 10) {
  return request<SiteSearchResult>(`${V1}/search`, 'GET', undefined, {
    params: { q: keyword, limit },
  })
}
