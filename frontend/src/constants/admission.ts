/**
 * 入服链路（白名单 / 考核）的状态文案与配色。
 *
 * 为什么不放 constants/status.ts：那里是内容发布状态（草稿 / 已发布 / 已下架），
 * 与「待审核 / 需补材料 / 待批阅」不是同一套枚举。混在一起最容易出现的后果是
 * 后端状态查不到标签，徽标渲染成空白，审核人看不出这条申请走到哪一步。
 */

import type { ExamStatus, WhitelistStatus } from '../types/view-models'

export const WHITELIST_STATUS_LABELS: Record<WhitelistStatus, string> = {
  DRAFT: '草稿',
  PENDING_REVIEW: '待审核',
  UNDER_REVIEW: '审核中',
  NEEDS_SUPPLEMENT: '需补材料',
  SUPPLEMENT_SUBMITTED: '已补材料',
  APPROVAL_BLOCKED: '待人工处理',
  APPROVED: '已通过',
  REJECTED: '未通过',
  WITHDRAWN: '已撤回',
  REMOVED: '已移出',
  REAPPLYING: '重新申请中',
  ARCHIVED: '已归档',
}

/** 徽标色调：与站内赭石 / 靛青 / 朱砂三色体系保持一致。 */
export const WHITELIST_STATUS_TONE: Record<WhitelistStatus, string> = {
  DRAFT: 'bg-ink-700 text-text-muted',
  PENDING_REVIEW: 'bg-ochre/15 text-ochre',
  UNDER_REVIEW: 'bg-indigo/15 text-indigo',
  NEEDS_SUPPLEMENT: 'bg-ochre/20 text-ochre',
  SUPPLEMENT_SUBMITTED: 'bg-indigo/15 text-indigo',
  APPROVAL_BLOCKED: 'bg-cinnabar/15 text-cinnabar',
  APPROVED: 'bg-jade/15 text-jade',
  REJECTED: 'bg-cinnabar/15 text-cinnabar',
  WITHDRAWN: 'bg-ink-700 text-text-muted',
  REMOVED: 'bg-ink-700 text-text-muted',
  REAPPLYING: 'bg-ochre/15 text-ochre',
  ARCHIVED: 'bg-ink-700 text-text-muted',
}

export const EXAM_STATUS_LABELS: Record<ExamStatus, string> = {
  DRAFT: '未开始',
  IN_PROGRESS: '答题中',
  PENDING_MANUAL_REVIEW: '待批阅',
  NEEDS_SUPPLEMENT: '需补答',
  SUPPLEMENT_SUBMITTED: '已补答',
  AUTO_PASSED: '自动通过',
  AUTO_FAILED: '未通过',
  MANUAL_PASSED: '批阅通过',
  MANUAL_FAILED: '批阅未通过',
  EXPIRED: '已过期',
  CANCELLED: '已取消',
}

export const EXAM_STATUS_TONE: Record<ExamStatus, string> = {
  DRAFT: 'bg-ink-700 text-text-muted',
  IN_PROGRESS: 'bg-indigo/15 text-indigo',
  PENDING_MANUAL_REVIEW: 'bg-ochre/15 text-ochre',
  NEEDS_SUPPLEMENT: 'bg-ochre/20 text-ochre',
  SUPPLEMENT_SUBMITTED: 'bg-indigo/15 text-indigo',
  AUTO_PASSED: 'bg-jade/15 text-jade',
  AUTO_FAILED: 'bg-cinnabar/15 text-cinnabar',
  MANUAL_PASSED: 'bg-jade/15 text-jade',
  MANUAL_FAILED: 'bg-cinnabar/15 text-cinnabar',
  EXPIRED: 'bg-ink-700 text-text-muted',
  CANCELLED: 'bg-ink-700 text-text-muted',
}

/** 服型文案：与白名单申请页的下拉保持一致。 */
export const SERVER_TYPE_LABELS: Record<string, string> = {
  SURVIVAL: '原版生电服',
  MODPACK: '整合包服',
}

/**
 * 驳回理由模板。
 *
 * 三条覆盖实际审核中最常见的三类原因：考核未达标、账号归属无法核实、身份信息不一致。
 * 点选只是填入输入框，审核人仍可改写 —— 模板是为了少打字，不是为了替审核人下结论。
 */
export const REJECT_REASON_TEMPLATES = [
  '考核成绩未达到通过标准，请复习服规后重新参加考核。',
  '游戏账号信息无法核实归属，请补充可验证的账号信息后重新申请。',
  '申请信息与群内身份不一致，请说明情况后重新提交。',
]

/** 通过时默认的审核意见，可编辑。 */
export const APPROVE_COMMENT_DEFAULT = '资料核验通过，准予加入白名单。'
