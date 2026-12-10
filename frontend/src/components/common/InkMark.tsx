/**
 * 静态墨晕 —— AuthBook 换页墨迹的「静止版」。
 *
 * 2026-12-11 花蝉：把登录页已经定下来的那套墨铺到其它门面页。
 * 唯一基准就是 AuthBook 里的多核墨晕，所以这里**不做任何新画法**：
 * 同一个 `.bm-ink-lobe` 类（四层 radial-gradient + 两层 mask 相乘），
 * 同一个 `bm-ink-displace-a/b/c`（App 顶层 InkFilters 全局定义）。
 *
 * 与换页墨迹的区别只有两点：
 *   1. 不缩放、不动 —— 静态落墨，不是动画；
 *   2. 核的位置固定（不随机）—— 每次刷新长得一样，截图/对比才可复现。
 *
 * ⚠ 必须先挂 <InkFilters />（App.tsx 已挂）。少了它，`filter: url(#…)` 指空，
 * 墨就退化成一个光边圆 —— 看得见墨，却没有絮状边。
 */
import { useAuthStore } from '../../store/authStore'

const LOBES = [
  // 主核：落在中心，最浓
  { ox: 0, oy: 0, d: 1, w: 1, rot: -8, squash: 1.04, seed: 0 },
  // 副核：偏右下，小一号、淡一档
  { ox: 0.19, oy: 0.23, d: 0.58, w: 0.6, rot: 14, squash: 0.93, seed: 1 },
  // 第三个核：偏左上，更小更淡 —— 三个核咬合，轮廓才不是圆
  { ox: -0.21, oy: 0.13, d: 0.44, w: 0.42, rot: 23, squash: 1.07, seed: 2 },
] as const

export function InkMark({
  size = 260,
  opacity = 0.5,
  tone = 'paper',
  className = '',
}: {
  /** 团径（px）。主核直径＝size，副核按 LOBES 里的比例缩 */
  size?: number
  /** 整团不透明度。门面页当背景用，0.3~0.55 之间就够，别压过正文 */
  opacity?: number
  /**
   * 底色取向：纸面（深墨，登录后的浅色页）| 暗底（宣纸白墨，深色视差页）。
   * 同一套核、同一套滤镜，只换颜色 —— 暗底上没有黑墨可看。
   */
  tone?: 'auto' | 'paper' | 'dark' | 'shade'
  className?: string
}) {
  // auto：跟着纸面主题走 —— 登录后的公开页是宣纸（深墨），未登录是深色壳（月白墨）。
  // 判据与 AppShell 的 paper 一致（那边是 isAuthenticated && !staff，公开页不需要后半段）。
  const authed = useAuthStore((state) => state.isAuthenticated)
  const resolved = tone === 'auto' ? (authed ? 'paper' : 'dark') : tone

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute ${resolved === 'paper' ? '' : `ink-mark--${resolved}`} ${className}`}
      style={{ width: size, height: size, opacity }}
    >
      {LOBES.map((l, i) => (
        <div
          key={i}
          className={`bm-ink-lobe bm-ink-lobe--${l.seed}`}
          style={{
            left: `${50 + l.ox * 100}%`,
            top: `${50 + l.oy * 100}%`,
            width: size * l.d,
            height: size * l.d,
            opacity: l.w,
            transform: `translate(-50%, -50%) rotate(${l.rot}deg) scale(1, ${l.squash})`,
          }}
        />
      ))}
    </div>
  )
}
