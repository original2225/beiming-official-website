/**
 * 后端 `GUIDE_TYPES` 的 15 种类型，必须逐字对齐 GuideModule:2056。
 *
 * 后台新建和用户投稿共用同一份，别再各写一遍——两边对不齐时，
 * 用户投的稿会因为一个不存在的 type 直接被 400 挡掉。
 * （曾经这里多列过一个 GAMEPLAY「玩法说明」，后端白名单里根本没有，
 *   选中它保存就是 40001，肉眼看不出来。）
 */
export const GUIDE_TYPE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'PLAY_GUIDE', label: '游玩指南' },
  { value: 'JOIN_GUIDE', label: '入服指南' },
  { value: 'SERVER_RULE', label: '服务器规则' },
  { value: 'ENGINEERING', label: '生电/工程' },
  { value: 'COMMAND_REFERENCE', label: '指令参考' },
  { value: 'CLIENT_SETUP', label: '客户端安装' },
  { value: 'JAVA_ENVIRONMENT', label: 'Java 环境' },
  { value: 'SERVER_ADDRESS', label: '服务器地址' },
  { value: 'DOWNLOAD_ACCELERATION', label: '下载加速' },
  { value: 'EXTERNAL_CHANNEL', label: '外部渠道' },
  { value: 'TROUBLESHOOTING', label: '故障排查' },
  { value: 'PLUGIN_GUIDE', label: '插件说明' },
  { value: 'ACTIVITY_GUIDE', label: '活动指南' },
  { value: 'PLAYER_GUIDE', label: '玩家指南' },
  { value: 'OTHER', label: '其他' },
]

/** 状态 → 中文，列表和抽屉共用 */
export const GUIDE_STATUS_LABEL: Record<string, string> = {
  DRAFT: '草稿',
  PENDING_REVIEW: '待审核',
  APPROVED: '已通过',
  PUBLISHED: '已发布',
  OFFLINE: '已下线',
  NEEDS_CHANGES: '待修改',
  REJECTED: '已驳回',
  ARCHIVED: '已归档',
  DELETED: '已删除',
}
