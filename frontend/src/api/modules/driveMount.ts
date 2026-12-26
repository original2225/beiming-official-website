/**
 * 盘位（drive-mount）前端接口 — 把外部网盘当只读盘位浏览与下载。
 *
 * 后端契约见 `docs/api-reference.md` 的 drive-mount 章节。三条要点：
 *   1. 只读。没有任何写接口，别在这里加 create/rename/move。
 *   2. 条目没有 resourceId —— 盘位文件不落本地库，不能和资源库的条目混在一张表里。
 *   3. 下载走 `contentUrl()` 拼出的直链，不是 fetch 拿 blob：
 *      视频要能拖进度（Range）、大文件要不占内存，只有把 URL 交给 <a>/<video> 才行。
 *      代价是直链带不上 Authorization 头，所以只对 visibility=PUBLIC 的盘位成立；
 *      要浏览 MEMBER_ONLY 盘位的内容，得先给它改成公开，或另做带签名的下载票（未做）。
 */
import { get, buildUrl } from '../client'

export type DriveMountVisibility = 'PUBLIC' | 'AUTHENTICATED' | 'MEMBER_ONLY'
export type DriveMountStatus = 'ACTIVE' | 'DISABLED' | 'UNAVAILABLE'
export type DriveSortKey =
  | 'name_asc' | 'name_desc'
  | 'size_asc' | 'size_desc'
  | 'modified_asc' | 'modified_desc'

/** 一块盘位。注意：字段里没有、也不该有 token / drive_id / 上游地址。 */
export interface DriveMount {
  mountId: string
  label: string
  provider: 'ONEDRIVE_PERSONAL'
  status: DriveMountStatus
  readOnly: boolean
  visibility: DriveMountVisibility
  rootLabel: string
  lastCheckedAt: string | null
}

export interface DriveQuota {
  mountId: string
  totalBytes: number | null
  usedBytes: number | null
  freeBytes: number | null
  checkedAt: string
}

export interface DriveEntry {
  name: string
  /** 相对盘位根的 POSIX 路径，直接回传给 entries/content 用 */
  path: string
  isDir: boolean
  sizeBytes: number
  mimeType: string | null
  modifiedAt: string | null
  childCount: number | null
  /** true = 存在但无法浏览（个人保管库）。界面要写「不支持」，不能当空的 */
  unsupported: boolean
}

export interface DriveEntryPage {
  mountId: string
  path: string
  parentPath: string | null
  entries: DriveEntry[]
  truncated: boolean
  /** 本次结果是否来自服务端短期缓存（2026-12-26 加） */
  cached?: boolean
  cachedAt?: string | null
}

export function listMounts() {
  return get<{ items: DriveMount[] }>('/api/v1/drive-mounts')
}

/** 配额。`refresh` 为 true 时跳过服务端短期缓存强制回源（用户点了刷新）。 */
export function getQuota(mountId: string, refresh = false) {
  return get<DriveQuota>(`/api/v1/drive-mounts/${encodeURIComponent(mountId)}/quota`, {
    params: refresh ? { refresh: 'true' } : undefined,
  })
}

/**
 * 目录列举。服务端对同一 mountId+path 有 30 秒短期缓存（一次列举要往 rclone →
 * Microsoft Graph 走一趟，实测 1.0–1.6 秒），所以进出目录、换排序都很快。
 * 想立刻看到远端变化就传 `refresh=true` —— 前端的「刷新目录」按钮走这条路。
 */
export function listEntries(
  mountId: string,
  path = '',
  sort: DriveSortKey = 'name_asc',
  refresh = false,
) {
  return get<DriveEntryPage>(`/api/v1/drive-mounts/${encodeURIComponent(mountId)}/entries`, {
    params: { path, sort, ...(refresh ? { refresh: 'true' } : {}) },
  })
}

/**
 * 下载/预览直链。交给 <a download> 或 <img>/<video> 的 src，不要喂给 fetch。
 * 路径按段编码，中文文件名和空格都要能过去。
 */
export function contentUrl(mountId: string, path: string) {
  return buildUrl(`/api/v1/drive-mounts/${encodeURIComponent(mountId)}/content`, { path })
}
