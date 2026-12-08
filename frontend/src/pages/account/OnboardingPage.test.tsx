/**
 * 入服流程页测试（按 phase 只展开当前步）：
 *   - 未登记（applicationId=null）→ 显示「开始准入登记」，不发保存请求
 *   - 已登记但资料未确认 → 显示「确认并继续」，调 confirmProfile
 *   - 资料确认但守则未确认 → 显示「我已读并同意」，调 confirmRules
 *   - 读进度失败 → 显示错误态 + 重试按钮
 *
 * 核心回归点：旧版无论哪一步都摆「保存选择」，未登记时点就 404 application not found。
 * 新版必须按 phase 只给当前该做的那一件事。
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const STEP = (key: string, status: string) => ({ key, label: key, status })

const getOnboardingProgress = vi.fn(async () => ({
  currentStep: 'ACCOUNT_READY',
  status: 'NOT_STARTED',
  applicationId: null as string | null,
  steps: [STEP('ACCOUNT_READY', 'COMPLETED')],
}))
const startOnboarding = vi.fn(async () => ({ applicationId: 'app-1' }))
const confirmProfile = vi.fn(async (_b: unknown) => ({}))
const confirmRules = vi.fn(async (_b: unknown) => ({}))
const chooseDirection = vi.fn(async (_b: unknown) => ({}))

vi.mock('../../api/modules/account', () => ({
  getOnboardingProgress: () => getOnboardingProgress(),
  startOnboarding: () => startOnboarding(),
  confirmProfile: (b: unknown) => confirmProfile(b),
  confirmRules: (b: unknown) => confirmRules(b),
  chooseDirection: (b: unknown) => chooseDirection(b),
}))

import { OnboardingPage } from './OnboardingPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <OnboardingPage />
    </MemoryRouter>,
  )
}

describe('OnboardingPage 入服流程', () => {
  beforeEach(() => {
    cleanup()
    getOnboardingProgress.mockClear()
    getOnboardingProgress.mockImplementation(async () => ({
      currentStep: 'ACCOUNT_READY',
      status: 'NOT_STARTED',
      applicationId: null,
      steps: [STEP('ACCOUNT_READY', 'COMPLETED')],
    }))
    startOnboarding.mockClear()
    startOnboarding.mockImplementation(async () => ({ applicationId: 'app-1' }))
    confirmProfile.mockClear()
    confirmProfile.mockImplementation(async () => ({}))
    confirmRules.mockClear()
    confirmRules.mockImplementation(async () => ({}))
    chooseDirection.mockClear()
    chooseDirection.mockImplementation(async () => ({}))
  })

  it('未登记时只显示「开始准入登记」，不出现保存方向按钮', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByText('建立准入登记')).toBeInTheDocument())
    expect(screen.getByRole('button', { name: '开始准入登记' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /确认并继续/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /我已读并同意/ })).not.toBeInTheDocument()
  })

  it('点开始准入登记调 startOnboarding', async () => {
    renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: '开始准入登记' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '开始准入登记' }))
    await waitFor(() => expect(startOnboarding).toHaveBeenCalledTimes(1))
  })

  it('已登记但资料未确认 → 显示「确认并继续」，点了调 confirmProfile', async () => {
    getOnboardingProgress.mockImplementation(async () => ({
      currentStep: 'PROFILE_CONFIRMED',
      status: 'IN_PROGRESS',
      applicationId: 'app-1',
      displayNameSnapshot: '新玩家',
      minecraftBindingSnapshot: { minecraftId: 'Steve_01' },
      steps: [STEP('ACCOUNT_READY', 'COMPLETED')],
    }))
    renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: '确认并继续' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '确认并继续' }))
    await waitFor(() => expect(confirmProfile).toHaveBeenCalledTimes(1))
  })

  it('资料已确认但守则未确认 → 显示「我已读并同意」，点了调 confirmRules', async () => {
    getOnboardingProgress.mockImplementation(async () => ({
      currentStep: 'RULES_CONFIRMED',
      status: 'IN_PROGRESS',
      applicationId: 'app-1',
      displayNameSnapshot: '新玩家',
      rules: { ruleContentId: 'rule-1', ruleVersion: 'v3', ruleTitle: '服务器守则' },
      steps: [STEP('PROFILE_CONFIRMED', 'COMPLETED')],
    }))
    renderPage()
    await waitFor(() => expect(screen.getByRole('button', { name: '我已读并同意' })).toBeInTheDocument())
    fireEvent.click(screen.getByRole('button', { name: '我已读并同意' }))
    await waitFor(() => expect(confirmRules).toHaveBeenCalledTimes(1))
  })

  it('读进度失败 → 显示错误态与重试按钮', async () => {
    getOnboardingProgress.mockImplementation(async () => {
      throw new Error('boom')
    })
    renderPage()
    await waitFor(() => expect(screen.getByText(/读取进度失败/)).toBeInTheDocument())
    expect(screen.getByRole('button', { name: '重试' })).toBeInTheDocument()
  })
})
