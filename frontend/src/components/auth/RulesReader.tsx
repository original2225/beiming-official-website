/**
 * 入服守则阅读器（花蝉 2026-12-26 要求）：
 *
 * 原话「这个地方可以做到不读直接点已阅读，能不能做出那种翻动完整并且规定 9s 倒计时
 * 之后才能点已阅读」——旧版只有一个外链《服务器守则》+ 一个直接可点的「我已读并同意」，
 * 等于不读也能过。这里改成：**条文内嵌、按章节一页页翻、每页至少停留 9 秒才解锁翻页，
 * 翻到最后一页且最后一页也满 9 秒后，「我已读并同意」才可点。**
 *
 * 几个决定（别随手改）：
 *  - 条文正文**不在这里硬编码**，从 `RULES_DOC_URL` 指向的官方文档结构取（见 rulesContent），
 *    守则/服规分层口径沿用 2026-11-28 那条：各服页面放服规，准入流程放「服务器守则」。
 *  - 倒计时按**页**计，不是整篇计：整篇一倒计时，用户可以在最后一页干等到点就点同意，
 *    等于还是没读。每页各自计时，读完一页才翻得动，翻页本身就是「必须走完全部」的约束。
 *  - 计时到点只是「解锁」，不自动翻页——自动翻页会让人觉得内容被人替自己划过去了。
 *  - `prefers-reduced-motion: reduce` 下关掉翻页动画，但**倒计时照旧**（那是对「读完」的
 *    最低时间要求，不是装饰）。
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, Clock } from 'lucide-react'

/** 每页至少要停留的秒数（花蝉定的 9 秒）。 */
export const RULE_PAGE_SECONDS = 9

export interface RulePage {
  /** 章节标题，如「成员公约」 */
  title: string
  /** 该章节下的条目，一条一句 */
  items: string[]
}

interface Props {
  /** 分好页的条文 */
  pages: RulePage[]
  /** 规则标题，用于页眉 */
  ruleTitle: string
  /** 规则版本 */
  ruleVersion?: string
  /** 条文来源（外链，供想读完整原文的人） */
  docUrl?: string
  /** 充满全部页面后点「我已读并同意」 */
  onConfirm: () => void
  /** 提交中，按钮显示提交态并禁用 */
  busy?: boolean
}

export function RulesReader({
  pages,
  ruleTitle,
  ruleVersion,
  docUrl,
  onConfirm,
  busy = false,
}: Props) {
  const [index, setIndex] = useState(0)
  const [left, setLeft] = useState(RULE_PAGE_SECONDS)
  /** 已读满的页码集合：翻回前面看过的地方不该再倒计时一遍。 */
  const [cleared, setCleared] = useState<Set<number>>(() => new Set())
  const timer = useRef<number | null>(null)

  const total = pages.length
  const page = pages[Math.min(index, total - 1)]
  const isLast = index === total - 1
  const unlocked = left <= 0
  const allCleared = cleared.size >= total

  // 每页各自倒计时。切页时重置；已读满的页直接显示 0。
  useEffect(() => {
    if (cleared.has(index)) {
      setLeft(0)
      return
    }
    setLeft(RULE_PAGE_SECONDS)
    timer.current = window.setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer.current ?? undefined)
          timer.current = null
          setCleared((s) => (s.has(index) ? s : new Set(s).add(index)))
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => {
      if (timer.current !== null) {
        window.clearInterval(timer.current)
        timer.current = null
      }
    }
    // cleared 不进依赖：它变的时候我们自己 setLeft(0)，再重跑会重复起计时器
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  const go = (next: number) => {
    if (next < 0 || next >= total) return
    // 只允许往后翻到「当前已读满」的位置：读满第 i 页才能去第 i+1 页
    const target = Math.min(next, cleared.size)
    if (target > index && !cleared.has(index)) return
    setIndex(target)
  }

  const progress = useMemo(
    () => Math.round((Math.min(cleared.size, total) / total) * 100),
    [cleared, total],
  )

  return (
    <div className="mt-4 border border-ink/10 bg-rice-50">
      {/* 页眉：规则名 + 版本 + 进度 */}
      <div className="flex items-baseline justify-between gap-3 border-b border-ink/10 px-4 py-2.5">
        <div className="min-w-0">
          <p className="truncate font-display text-sm text-text-primary">{ruleTitle}</p>
          {ruleVersion && (
            <p className="text-[10px] tracking-[0.14em] text-text-muted">版本 {ruleVersion}</p>
          )}
        </div>
        <span className="shrink-0 text-[11px] tabular-nums text-text-muted">
          第 {index + 1} / {total} 页
        </span>
      </div>

      {/* 进度条 */}
      <div className="h-0.5 bg-ink/10" aria-hidden>
        <div
          className="h-full bg-ochre transition-[width] duration-300"
          style={{ width: `${progress}%` }}
        />
      </div>

      {/* 正文页 */}
      <div className="min-h-[220px] px-4 py-4">
        <h3 className="font-display text-base text-indigo">{page.title}</h3>
        <ul className="mt-3 space-y-2">
          {page.items.map((item, i) => (
            <li
              key={i}
              className="flex gap-2 text-[13.5px] leading-[1.9] text-text-primary"
            >
              <span
                className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-ochre"
                aria-hidden
              />
              <span className="flex-1">{item}</span>
            </li>
          ))}
        </ul>
        {docUrl && (
          <a
            href={docUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-4 inline-block font-display text-xs text-indigo underline-offset-2 hover:underline"
          >
            查看完整原文 →
          </a>
        )}
      </div>

      {/* 页脚：翻页 + 倒计时 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink/10 px-4 py-2.5">
        <button
          type="button"
          onClick={() => go(index - 1)}
          disabled={index === 0}
          className="flex items-center gap-1 text-xs text-ochre hover:text-indigo
            disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft size={14} />
          上一页
        </button>

        <span
          className="flex items-center gap-1.5 text-[11px] tabular-nums text-text-muted"
          aria-live="polite"
        >
          <Clock size={12} />
          {cleared.has(index) ? '本页已读' : `${left} 秒后可读下一页`}
        </span>

        {isLast ? (
          <span className="text-[11px] text-text-muted">
            {allCleared ? '已读完全部条文' : '请读完全部条文'}
          </span>
        ) : (
          <button
            type="button"
            onClick={() => go(index + 1)}
            disabled={!unlocked}
            title={unlocked ? undefined : `读满 ${RULE_PAGE_SECONDS} 秒后才能翻页`}
            className="flex items-center gap-1 text-xs text-ochre hover:text-indigo
              disabled:cursor-not-allowed disabled:opacity-40"
          >
            下一页
            <ChevronRight size={14} />
          </button>
        )}
      </div>

      {/* 最后一页才出现的「我已读并同意」 */}
      {isLast && (
        <div className="border-t border-ink/10 px-4 py-3">
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy || !allCleared}
            className="btn-ink flex items-center gap-1.5 text-sm disabled:opacity-40"
            title={allCleared ? undefined : '读完全部条文后才能确认'}
          >
            {busy ? '提交中…' : (
              <>
                <Check size={14} />
                我已读并同意
              </>
            )}
          </button>
          {!allCleared && (
            <p className="mt-2 text-[11px] text-text-muted">
              还有 {total - cleared.size} 页没读完，读完才能确认。
            </p>
          )}
        </div>
      )}
    </div>
  )
}
