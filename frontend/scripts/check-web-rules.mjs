#!/usr/bin/env node
/**
 * 交互规约守卫（2026-12-08 起）。
 *
 * 规则来源：vercel-labs/agent-skills 的 web-design-guidelines（100+ 条）
 * 里能在源码层静态判定的那几条，落成构建门禁。教训卡：
 * knowledge_base/reflections/2026-12-08-0054-...北冥官网美化的外部资源...
 *
 * 为什么只守静态可判的：动效手感、视觉层级那种东西代码里查不出来，
 * 硬凑规则只会逼人写假通过。这里只收「写了就一定是 bug」的。
 *
 * 硬失败（exit 1）：
 *   R1  transition: all / transition-all —— 会把 outline、width、background-image
 *       一起补间，触发 layout+paint，且无法预期。必须列出真正要动的属性。
 *   R2  transition-property 里出现 all
 * 只报告（不失败）：
 *   R3  outline-none / outline: none 且同文件没有 focus-visible 替代
 *   R4  时长 > 300ms 的 transition（动画类优先级另算，先看一眼清单）
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

const root = join(process.cwd(), 'src')
const skipDirs = new Set(['node_modules', 'dist', '.git'])
const hard = []
const soft = []

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    if (skipDirs.has(entry)) continue
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) walk(full)
    else if (/\.(tsx?|jsx?|css)$/.test(entry)) check(full)
  }
}

function check(file) {
  const text = readFileSync(file, 'utf8')
  const rel = relative(process.cwd(), file).replace(/\\/g, '/')
  const lines = text.split(/\r?\n/)

  lines.forEach((line, i) => {
    const at = `${rel}:${i + 1}`
    // 注释行不算
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) return

    if (/(^|[^\w-])transition-all([^\w-]|$)/.test(line)) {
      hard.push(`${at}  transition-all → 指明属性（transition-colors / transition-shadow / transition-[...]）`)
    }
    if (/transition(-property)?\s*:\s*all\b/.test(line)) {
      hard.push(`${at}  transition(-property): all → 列出属性`)
    }
    if (/outline-none|outline:\s*none/.test(line)) {
      // 有 focus-visible 环，或用 focus:ring/border/bg 顶上也算给了焦点反馈
      const hasFocusAlt =
        /focus-visible:/.test(text) ||
        /focus:(ring|outline|border|bg|text|shadow)/.test(text) ||
        /:focus-visible/.test(text) ||
        /:focus\s*\{/.test(text)
      if (!hasFocusAlt) soft.push(`${at}  outline 被抹掉，同文件没有 focus-visible / focus:ring 替代`)
    }
    const dur = line.match(/transition[^;]*?(\d+(?:\.\d+)?)(m?s)/)
    if (dur) {
      const ms = dur[2] === 's' ? parseFloat(dur[1]) * 1000 : parseFloat(dur[1])
      if (ms > 300) soft.push(`${at}  过渡 ${ms}ms > 300ms（检查是否真的需要这么长）`)
    }
  })
}

walk(root)

if (soft.length) {
  console.warn(`[web-rules] 提示 ${soft.length} 条（不阻断构建）`)
  for (const s of soft.slice(0, 20)) console.warn('  ' + s)
  if (soft.length > 20) console.warn(`  …另有 ${soft.length - 20} 条`)
}
if (hard.length) {
  console.error(`[web-rules] 违规 ${hard.length} 条：`)
  for (const h of hard) console.error('  ' + h)
  console.error('[web-rules] 规则见 knowledge_base 2026-12-08 外部资源卡；transition: all 是明确禁止项。')
  process.exit(1)
}
console.log('[web-rules] OK — 没有 transition: all；软提示见上')
