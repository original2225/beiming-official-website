#!/usr/bin/env node
/**
 * 产物令牌守卫（2026-12-03）。
 *
 * 为什么守产物而不是守源码：这类坑（`border-ink/10` 没生成）在源码里完全合法，
 * 只有 Tailwind 编译完才知道它有没有出选择器。源码层断言只能查「@theme 有没有声明」，
 * 查不到「类到底生成没有」，所以读 dist。
 *
 * 判据：源码里每一处**不带变体前缀**的 `border-ink/<n>`，产物里都必须有对应选择器。
 * 带 `hover:` / `focus:` 前缀的只在悬停态出现，不要求基础类存在。
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const distDir = join(process.cwd(), 'dist', 'assets')
let files = []
try {
  files = readdirSync(distDir).filter((f) => f.endsWith('.css'))
} catch {
  console.error('[tokens] 找不到 dist/assets，先跑 vite build')
  process.exit(1)
}
const css = files.map((f) => readFileSync(join(distDir, f), 'utf8')).join('\n')

/** 扫源码里真正用到的基类（排除 `hover:border-ink/10` 这种变体）。 */
function scanSource(dir) {
  const out = new Set()
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (['node_modules', 'dist', '.git'].includes(entry.name)) continue
      for (const v of scanSource(full)) out.add(v)
    } else if (/\.(tsx?|jsx?)$/.test(entry.name)) {
      const text = readFileSync(full, 'utf8')
      for (const m of text.matchAll(/(^|[^\w:-])border-ink\/(\d+)/g)) out.add(m[2])
    }
  }
  return out
}

const variants = [...scanSource(join(process.cwd(), 'src'))].sort()
const missing = variants.filter((n) => !css.includes(`.border-ink\\/${n}`))

if (!variants.length) {
  console.error('[tokens] 源码里没扫到 border-ink/<n> 用法，守卫失去意义，检查扫描路径')
  process.exit(1)
}
if (missing.length) {
  console.error('[tokens] 产物里缺少这些选择器：', missing.map((n) => `.border-ink\\/${n}`).join(', '))
  console.error('[tokens] 原因通常是 @theme 少了基色令牌（例如 --color-ink），Tailwind v4 不为未声明的令牌生成工具类。')
  process.exit(1)
}
console.log(`[tokens] OK — ${variants.length} 个 ink 变体（${variants.join('/')}）都在产物里`)
