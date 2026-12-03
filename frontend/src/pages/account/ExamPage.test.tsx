/**
 * 考核页双视图（2026-12-02 花蝉定）：
 *   - 普通玩家只看自己的考核记录，**不应**去调阅卷人接口
 *   - 阅卷人（OWNER / ADMIN / HELPER）必须多出「待批阅的新人试卷」一段
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'

const mySessions = {
  items: [{ sessionId: 's-1', title: '生存服考核', status: 'AUTO_PASSED', createdAt: '2026-12-01T10:00:00Z' }],
  page: 1,
  pageSize: 20,
  total: 1,
}

const pendingSessions = {
  items: [{ sessionId: 's-2', displayNameSnapshot: '新人甲', status: 'PENDING_MANUAL_REVIEW', createdAt: '2026-12-02T09:00:00Z' }],
  page: 1,
  pageSize: 20,
  total: 1,
}

const getMyExamSessions = vi.fn(async () => mySessions)
const getAdminExamSessions = vi.fn(async (params?: Record<string, unknown>) => {
  // 2026-12-03：组件改成一次请求带逗号分隔的多个状态（PENDING_MANUAL_REVIEW,SUPPLEMENT_SUBMITTED），
  // 这里按集合判断，别再全等 —— 否则一条都匹配不上，待阅卷队列永远是空的。
  const statuses = String(params?.status ?? '').split(',')
  return statuses.includes('PENDING_MANUAL_REVIEW') ? pendingSessions : { ...pendingSessions, items: [] }
})

vi.mock('../../api/modules/account', () => ({
  getMyExamSessions: () => getMyExamSessions(),
  getAdminExamSessions: (params?: Record<string, unknown>) => getAdminExamSessions(params),
}))

let currentRole: 'USER' | 'HELPER' = 'USER'
vi.mock('../../hooks/useCurrentUser', () => ({
  useCurrentUser: () => ({
    userId: 'usr_1',
    publicId: '丙午-0001',
    role: currentRole,
    username: 'tester',
    createdAt: '2026-11-24T10:00:00Z',
  }),
}))

import { ExamPage } from './ExamPage'

describe('ExamPage 双视图', () => {
  beforeEach(() => {
    cleanup()
    getMyExamSessions.mockClear()
    getAdminExamSessions.mockClear()
  })

  it('普通玩家不请求阅卷人接口，也看不到待批阅段', async () => {
    currentRole = 'USER'
    render(<MemoryRouter><ExamPage /></MemoryRouter>)
    expect(await screen.findByText('生存服考核')).toBeTruthy()
    expect(screen.getByText('我的考核记录')).toBeTruthy()
    expect(screen.queryByText(/待批阅的新人试卷/)).toBeNull()
    expect(getAdminExamSessions).not.toHaveBeenCalled()
  })

  it('阅卷人多出待批阅段，并带出考生名字', async () => {
    currentRole = 'HELPER'
    render(<MemoryRouter><ExamPage /></MemoryRouter>)
    expect(await screen.findByText(/待批阅的新人试卷/)).toBeTruthy()
    expect(await screen.findByText(/新人甲/)).toBeTruthy()
    expect(getAdminExamSessions).toHaveBeenCalled()
  })

  it('注册记录里显示对外账号 ID，不是内部 usr_ 主键', async () => {
    currentRole = 'USER'
    render(<MemoryRouter><ExamPage /></MemoryRouter>)
    expect(await screen.findByText('丙午-0001')).toBeTruthy()
  })
})
