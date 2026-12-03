/** 幂等键：文档要求 8-80 字符，优先 UUID，环境不支持时退回时间戳随机串。 */
export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return `idem-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`
}
