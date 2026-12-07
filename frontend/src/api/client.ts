/**
 * API 客户端 — 统一请求、自动挂认证头、响应解析、错误抛出
 * 供 api/modules/*.ts 和 hooks/useRequest.ts 引用
 */

import type { ApiResponse, RequestOptions } from '../types/api'
import { ApiError } from '../types/api'
import { API_BASE_URL, API_TIMEOUT } from '../constants/api'

let tokenGetter: (() => string | null) | null = null

/** 注册 token 获取函数，拉起 app 时由 authStore 调用 */
export function setTokenGetter(fn: () => string | null) {
  tokenGetter = fn
}

let unauthorizedHandler: (() => void) | null = null

/**
 * 注册「登录态已失效」回调，由 providers 在启动时挂上。
 *
 * <p>为什么要全局处理：会话过期后后端一律回 401 / 41001，但前端持久化的 user 对象还在，
 * 顶栏照旧显示用户名和首字母，用户以为自己还登录着。这时点上传头像、提交白名单都只会
 * 拿到 401，页面报一句「失败」——2026-12-01 的「头像不能上传」就是这么来的。
 * 收到这个信号必须清掉登录态并把人送回登录页，不能静默吞掉。
 */
export function setUnauthorizedHandler(fn: () => void) {
  unauthorizedHandler = fn
}

/**
 * 在途请求登记：点站内链接换页时，把上一个页面还没回来的请求一起取消。
 *
 * <p>为什么要做：顶栏连点两下时，旧页面的请求不会因为组件卸载而停下。浏览器同域只有
 * 6 个并发连接，两三个页面叠起来就把队列占满，后面的请求要排队等前一批超时（15s）——
 * 表现就是「点了没反应、像卡死」。
 *
 * <p>为什么在「点击」时取消而不是「路由变化后」：路由变化时新页面的请求往往已经发出去了
 * （子组件 effect 先于父组件跑），那时再一刀切会把刚发的请求也砍掉。点击发生在导航之前，
 * 此刻在途的必然是旧页面的，取消它没有误伤。
 */
const inflight = new Set<AbortController>()

/** 取消所有在途请求。 */
export function abortPendingRequests() {
  inflight.forEach((controller) => controller.abort('navigate'))
  inflight.clear()
}

/** 构建完整请求 URL */
export function buildUrl(path: string, params?: Record<string, string | number | boolean | undefined>): string {
  // 同源部署时 API_BASE_URL 是空串，而 new URL(path, '') 会抛 Invalid URL，
  // 所以用当前页 origin 兜底算查询串，最后仍返回相对路径。
  const base = API_BASE_URL || (typeof window !== 'undefined' ? window.location.origin : 'http://localhost')
  const url = new URL(path, base)
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined) url.searchParams.set(k, String(v))
    })
  }
  return API_BASE_URL ? url.toString() : `${url.pathname}${url.search}`
}

/** 统一请求，自动解析 ApiResponse，code !== 0 抛出 ApiError */
export async function request<T>(
  path: string,
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  options: RequestOptions = {},
): Promise<T> {
  const { params, headers, signal } = options

  const controller = new AbortController()
  const timeoutId = setTimeout(() => controller.abort(), API_TIMEOUT)
  const abortSignal = signal ?? controller.signal
  // 调用方自带 signal 时不登记：那条请求的生死归调用方管（上传之类的长任务），别被导航顺带砍掉
  if (!signal) inflight.add(controller)

  const url = buildUrl(path, params)

  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers: {
        // FormData 必须交给浏览器自己设 Content-Type（要带 boundary），
        // 手写 application/json 会把 multipart 请求体当字符串发出去。
        ...(body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
        ...(tokenGetter?.() ? { Authorization: `Bearer ${tokenGetter!()}` } : {}),
        ...headers,
      },
      body: body instanceof FormData ? body : body ? JSON.stringify(body) : undefined,
      signal: abortSignal,
    })
  } catch (e) {
    clearTimeout(timeoutId)
    if (!signal) inflight.delete(controller)
    // abort 有两个来源：超时、或者路由已经切走。前者要提示人重试，后者页面都不在了，别再往外弹错。
    const aborted = controller.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')
    if (aborted) {
      if (!signal && controller.signal.reason === 'navigate') throw new ApiError(0, '请求已取消')
      throw new ApiError(0, '请求超时，请检查网络后重试')
    }
    throw new ApiError(
      0,
      `无法连接到服务器（${API_BASE_URL}）。可能是后端未启动、网络中断，或浏览器拦截了跨域请求。`,
    )
  }

  clearTimeout(timeoutId)
  if (!signal) inflight.delete(controller)

  // 非 2xx 也要读响应体：后端在 4xx/5xx 时同样返回 { code, message }，
  // 直接把状态码丢掉会让「邀请码已用尽」这类具体原因变成一句「请求失败」。
  let json: ApiResponse<T> | null = null
  try {
    json = (await res.json()) as ApiResponse<T>
  } catch {
    json = null
  }

  if (json && typeof json.code === 'number') {
    if (json.code !== 0) {
      // token 过期/被清掉时后端回 41001（HTTP 401）。先通知全局清登录态，
      // 再抛错，避免页面停在「看着已登录、做什么都失败」的状态里。
      if (json.code === 41001 || res.status === 401) unauthorizedHandler?.()
      throw new ApiError(json.code, json.message || `请求失败（HTTP ${res.status}）`, json.requestId, json.errors)
    }
    return json.data
  }

  // 响应体不是约定的 { code, message } 结构（网关 502 HTML 页、静态服务兜底页等）
  throw new ApiError(0, `服务器返回异常响应（HTTP ${res.status}），请稍后重试`)
}

// 便捷方法
export const get = <T>(path: string, options?: RequestOptions) => request<T>(path, 'GET', undefined, options)
export const post = <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>(path, 'POST', body, options)
export const put = <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>(path, 'PUT', body, options)
export const patch = <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>(path, 'PATCH', body, options)
export const del = <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>(path, 'DELETE', body, options)
