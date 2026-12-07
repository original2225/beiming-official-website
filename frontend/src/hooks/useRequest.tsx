/**
 * 页面级请求 hook — 管理 loading / error / data 三个状态
 * 供页面组件调用 API 时使用
 *
 * 2026-12-07 加两个守卫（花蝉报「连续点顶栏卡顿」时查出来的）：
 * 1. **只认最后一次请求**：快速连点导航时，A 页发起的请求会在 B 页挂载之后才返回。
 *    没有守卫时它会把 B 页的状态覆盖成 A 页的数据（旧响应覆盖新状态），表现为
 *    「切过去了又跳回去」或「内容闪两下」。
 * 2. **卸载后不再 setState**：组件已卸载时 setState 是空转，React 18 虽不报错，
 *    但配合上一条会把状态写得乱七八糟。
 *
 * 注意：这只挡住「结果错乱」，不取消网络请求本身。真正省流量要在 api 层传
 * AbortController（`api/client.ts` 的 request 已支持 `signal` 选项），
 * 那需要改每个页面的调用点，属于另一轮的事。
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError } from '../types/api'

interface UseRequestState<T> {
  data: T | null
  loading: boolean
  error: ApiError | null
}

interface UseRequestReturn<T> extends UseRequestState<T> {
  run: (fn: () => Promise<T>) => Promise<T | undefined>
  reset: () => void
}

export function useRequest<T>(): UseRequestReturn<T> {
  const [state, setState] = useState<UseRequestState<T>>({
    data: null,
    loading: false,
    error: null,
  })

  /** 请求序号：只有序号等于最新值的那次响应才允许写状态。 */
  const seqRef = useRef(0)
  /** 挂载标记：卸载后丢弃所有迟到响应。 */
  const aliveRef = useRef(true)

  useEffect(() => {
    aliveRef.current = true
    return () => {
      aliveRef.current = false
    }
  }, [])

  const run = useCallback(async (fn: () => Promise<T>): Promise<T | undefined> => {
    const seq = ++seqRef.current
    const fresh = () => aliveRef.current && seq === seqRef.current

    setState({ data: null, loading: true, error: null })
    try {
      const data = await fn()
      if (!fresh()) return undefined
      setState({ data, loading: false, error: null })
      return data
    } catch (e) {
      if (!fresh()) return undefined
      const error = e instanceof ApiError ? e : new ApiError(-1, String(e))
      setState({ data: null, loading: false, error })
    }
  }, [])

  const reset = useCallback(() => {
    seqRef.current += 1
    setState({ data: null, loading: false, error: null })
  }, [])

  return { ...state, run, reset }
}
