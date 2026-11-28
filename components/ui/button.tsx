"use client"
import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

type Variant = 'primary' | 'secondary' | 'ghost' | 'outline' | 'danger'
type Size    = 'sm' | 'md' | 'lg' | 'icon'

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant
  size?:    Size
  loading?: boolean
}

const SIZE: Record<Size, string> = {
  sm:   'h-7 px-3 text-xs rounded-lg',
  md:   'h-9 px-4 text-sm rounded-xl',
  lg:   'h-11 px-6 text-base rounded-xl',
  icon: 'h-9 w-9 rounded-xl',
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', loading, disabled, children, style, ...props }, ref) => {
    const variantStyle: React.CSSProperties = {
      primary:   { background: 'var(--bw-primary)', color: '#fff' },
      secondary: { background: 'var(--bw-surface-3)', color: 'var(--bw-text)', border: '1px solid var(--bw-border)' },
      ghost:     { background: 'transparent', color: 'var(--bw-text-muted)' },
      outline:   { background: 'transparent', color: 'var(--bw-primary)', border: '1px solid var(--bw-primary)' },
      danger:    { background: 'rgba(239,68,68,0.1)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)' },
    }[variant]

    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        style={{ ...variantStyle, ...style }}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium',
          'transition-all duration-200 cursor-pointer',
          'disabled:pointer-events-none disabled:opacity-50',
          'focus-visible:outline-2 focus-visible:outline-offset-2',
          SIZE[size],
          className,
        )}
        {...props}
      >
        {loading && (
          <svg className="h-4 w-4 animate-spin" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" strokeDasharray="30 60" />
          </svg>
        )}
        {children}
      </button>
    )
  }
)
Button.displayName = 'Button'
