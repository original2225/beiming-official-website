/**
 * 印章装饰组件
 *
 * 纯装饰，对读屏隐藏（aria-hidden）。它是标题前面那个红方块里的单字，
 * 和后面的标题拼起来会被念成「考考核后台」「资资源管理」——45 处标题全中招。
 * 视觉不变，只是不再进无障碍树。
 */

interface SealProps {
  text?: string
  className?: string
}

export function Seal({ text = '印', className = '' }: SealProps) {
  return (
    <span
      aria-hidden="true"
      className={`
        inline-flex items-center justify-center
        w-8 h-8 rounded-sm
        bg-cinnabar text-rice-50
        font-display text-[0.8rem] leading-none
        shadow-sm select-none
        -rotate-6 border border-cinnabar/40
        ${className}
      `}
    >
      {text}
    </span>
  )
}
