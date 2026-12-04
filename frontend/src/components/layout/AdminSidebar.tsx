/**
 * 后台侧边栏。
 *
 * 2026-12-03：原来固定 w-48 常驻，375px 屏幕上把正文挤到只剩 183px，
 * /admin/content 直接横向溢出 116px。桌面保持常驻，窄屏改成左侧抽屉，
 * 由 AppShell 提供入口与遮罩。
 */

import { Link, useLocation } from 'react-router-dom'
import { ROUTES } from '../../constants/routes'
import { cn } from '../../utils/cn'

const ITEMS = [
  { label: '概览', to: ROUTES.ADMIN },
  { label: '待办中心', to: ROUTES.ADMIN_TODOS },
  { label: '模块状态', to: ROUTES.ADMIN_MODULES },
  { label: '操作日志', to: ROUTES.ADMIN_AUDIT_LOGS },
  { label: '用户管理', to: ROUTES.ADMIN_USERS },
  { label: '邀请码', to: ROUTES.ADMIN_INVITATIONS },
  { label: '内容管理', to: ROUTES.ADMIN_CONTENT },
  { label: '入服审核', to: ROUTES.ADMIN_APPROVALS },
  { label: '考核后台', to: ROUTES.ADMIN_EXAMS },
  { label: '举报处理', to: ROUTES.ADMIN_REPORTS },
  { label: '板块管理', to: ROUTES.ADMIN_BOARDS },
  { label: '指南管理', to: ROUTES.ADMIN_GUIDES },
  { label: '素材管理', to: ROUTES.ADMIN_MATERIALS },
  { label: '资源管理', to: ROUTES.ADMIN_RESOURCES },
  { label: '修正建议', to: ROUTES.ADMIN_GUIDE_FEEDBACK },
  { label: '通知投递', to: ROUTES.ADMIN_NOTIFICATIONS },
  { label: '评论审核', to: ROUTES.ADMIN_COMMENTS },
  { label: '白名单录入', to: ROUTES.ADMIN_WHITELIST_DIRECT },
  { label: '后台设置', to: ROUTES.ADMIN_SETTINGS },
]

export function AdminSidebar({ open = false, onClose }: { open?: boolean; onClose?: () => void }) {
  const location = useLocation()

  return (
    <aside
      className={cn(
        'bg-surface border-r border-ink-600/30 p-3 flex flex-col gap-1',
        // 桌面：常驻左栏
        'lg:static lg:w-48 lg:min-h-full lg:translate-x-0',
        // 窄屏：覆盖式抽屉，收起时移出视口（transition 让打开关闭有方向感）
        'fixed inset-y-0 left-0 z-40 w-64 max-w-[78vw] overflow-y-auto transition-transform duration-200 lg:transition-none',
        open ? 'translate-x-0' : '-translate-x-full',
      )}
    >
      <h3 className="font-display text-xs text-text-muted uppercase tracking-wider mb-2 px-2">
        后台管理
      </h3>
      {ITEMS.map((item) => (
        <Link
          key={item.to}
          to={item.to}
          onClick={onClose}
          className={`px-2 py-2 text-sm rounded-md
            ${location.pathname === item.to
              ? 'bg-indigo text-rice-50'
              : 'text-text-secondary hover:text-text-primary hover:bg-surface-light'
            }`}
        >
          {item.label}
        </Link>
      ))}
    </aside>
  )
}
