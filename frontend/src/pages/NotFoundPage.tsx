/** 未匹配路由的兜底页 —— 有它，任何打错的地址都不会变成一张空白页 */
import { Link, useLocation } from 'react-router-dom'
import { PageLayout } from '../components/layout/PageLayout'
import { Seal } from '../components/common/Seal'
import { InkStroke } from '../components/common/InkStroke'
import { ROUTES } from '../constants/routes'

export function NotFoundPage() {
  const { pathname } = useLocation()
  return (
    <PageLayout variant="public">
      <div className="flex flex-col items-center justify-center py-24 text-center">
        <div className="mb-4 flex items-center gap-2">
          <Seal text="迷" />
          <h1 className="font-display text-2xl text-indigo">此页不存在</h1>
        </div>
        <InkStroke className="mb-6 max-w-xs" />
        <p className="text-sm text-text-muted mb-6">
          没有找到 <code className="text-ochre">{pathname}</code>
        </p>
        <div className="flex gap-3">
          <Link to={ROUTES.HOME} className="btn-ink">回首页</Link>
          <Link to={ROUTES.ANNOUNCEMENTS} className="btn-ink-ghost">看公告</Link>
        </div>
      </div>
    </PageLayout>
  )
}
