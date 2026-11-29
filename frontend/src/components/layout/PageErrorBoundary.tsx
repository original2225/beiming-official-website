/**
 * 页面级错误边界。
 *
 * 为什么必须有：React 19 里**未捕获的渲染期异常会卸载整棵树** ——
 * 表现不是「这块内容没了」，而是 root 被清空、整页全白、连顶栏和返回按钮一起消失，
 * 用户只会觉得「网站卡死了、退不回去」。
 *
 * 2026-11-29 实测事故：ChangelogPage 读 `c.tags.length`，而后端字段叫 `groups`，
 * `c.tags` 是 undefined → TypeError → 整个站点从更新日志页起白屏。
 * 根因是类型声明与接口不符（已改），但**类型永远可能说谎**，所以还需要这层兜底：
 * 一个页面写错，只坏这一屏，壳还在、还能点走。
 *
 * 放在 ShellRoute 里面、页面外面 —— 这样兜住的只有内容区，顶栏和侧栏不受影响。
 */
import { Component, type ErrorInfo, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  error: Error | null
}

export class PageErrorBoundary extends Component<Props, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // 控制台留全栈：白屏时唯一的现场证据。
    console.error('[PageErrorBoundary] 页面渲染失败：', error, info.componentStack)
  }

  render() {
    const { error } = this.state
    if (!error) return this.props.children

    return (
      <div className="panel-ink p-6 my-6">
        <h2 className="font-display text-lg text-cinnabar mb-2">这个页面没能显示出来</h2>
        <p className="text-sm text-text-secondary mb-3">
          页面在渲染时出了错，其它页面不受影响，可以用上方导航离开。
        </p>
        <pre className="text-xs text-text-muted whitespace-pre-wrap break-all mb-4">
          {error.name}: {error.message}
        </pre>
        <button
          type="button"
          className="btn-ink text-xs px-3 py-1.5"
          onClick={() => this.setState({ error: null })}
        >
          重试一次
        </button>
      </div>
    )
  }
}
