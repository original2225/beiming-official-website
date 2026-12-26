/**
 * RulesReader —— 「不读完不许点同意」的门槛就是这个组件在管。
 *
 * 花蝉 2026-12-26 的要求：翻动完整 + 每页 9 秒倒计时之后才能点「我已读并同意」。
 * 这里用假计时器把几种绕过路径都钉住：
 *   · 一进来就点下一頁 → 不行
 *   · 没读满 9 秒就点 → 不行
 *   · 只读了第一页就想跳到最后一页 → 不行（只能翻到「已读满」的边界）
 *   · 全部读完 → 同意按钮才出现且可点
 */
import { describe, it, expect, vi } from 'vitest'
import { render, screen, act, fireEvent } from '@testing-library/react'
import { RulesReader, RULE_PAGE_SECONDS, type RulePage } from './RulesReader'

const PAGES: RulePage[] = [
  { title: '第一页', items: ['条目一', '条目二'] },
  { title: '第二页', items: ['条目三'] },
  { title: '第三页', items: ['条目四'] },
]

const renderReader = (onConfirm = vi.fn()) =>
  render(
    <RulesReader
      pages={PAGES}
      ruleTitle="测试守则"
      ruleVersion="v1"
      onConfirm={onConfirm}
    />,
  )

/** 把当前页读满（推进 9 秒） */
const readCurrentPage = () =>
  act(() => {
    vi.advanceTimersByTime(RULE_PAGE_SECONDS * 1000)
  })

describe('RulesReader', () => {
  it('一进来「下一页」是禁用的，且看不到同意按钮', () => {
    vi.useFakeTimers()
    try {
      renderReader()
      expect(screen.getByRole('button', { name: /下一页/ })).toBeDisabled()
      expect(screen.queryByRole('button', { name: /我已读并同意/ })).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('读满 9 秒后「下一页」才可用', () => {
    vi.useFakeTimers()
    try {
      renderReader()
      expect(screen.getByRole('button', { name: /下一页/ })).toBeDisabled()
      readCurrentPage()
      expect(screen.getByRole('button', { name: /下一页/ })).toBeEnabled()
    } finally {
      vi.useRealTimers()
    }
  })

  it('没读满就想往后翻，翻不动', () => {
    vi.useFakeTimers()
    try {
      renderReader()
      const next = screen.getByRole('button', { name: /下一页/ })
      fireEvent.click(next)
      // 点不动，还停在第一页
      expect(screen.getByText('第一页')).toBeInTheDocument()
      expect(screen.getByText('第 1 / 3 页')).toBeInTheDocument()
    } finally {
      vi.useRealTimers()
    }
  })

  it('全部读完后同意按钮出现且可点，点击回调一次', () => {
    vi.useFakeTimers()
    try {
      const onConfirm = vi.fn()
      renderReader(onConfirm)

      // 逐页读满并翻页
      for (let page = 0; page < PAGES.length - 1; page += 1) {
        readCurrentPage()
        fireEvent.click(screen.getByRole('button', { name: /下一页/ }))
      }
      // 最后页还没读满 → 同意按钮存在但禁用
      const agree = screen.getByRole('button', { name: /我已读并同意/ })
      expect(agree).toBeDisabled()
      expect(onConfirm).not.toHaveBeenCalled()

      readCurrentPage()
      expect(screen.getByRole('button', { name: /我已读并同意/ })).toBeEnabled()
      fireEvent.click(screen.getByRole('button', { name: /我已读并同意/ }))
      expect(onConfirm).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('倒计时按页各自计，翻页后重新从 9 秒开始', () => {
    vi.useFakeTimers()
    try {
      renderReader()
      readCurrentPage()
      fireEvent.click(screen.getByRole('button', { name: /下一页/ }))
      // 到第 2 页：又回到禁用
      expect(screen.getByText('第 2 / 3 页')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: /下一页/ })).toBeDisabled()
    } finally {
      vi.useRealTimers()
    }
  })
})
