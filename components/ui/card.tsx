import { forwardRef } from 'react'
import { cn } from '@/lib/utils'

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  hover?: boolean
  glow?:  boolean
}

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className, hover = false, glow = false, children, style, ...props }, ref) => (
    <div
      ref={ref}
      style={{
        background: 'var(--bw-surface-1)',
        border: '1px solid var(--bw-border)',
        borderRadius: '1rem',
        padding: '1.25rem',
        boxShadow: glow ? '0 0 24px var(--bw-glow)' : '0 1px 3px rgba(0,0,0,0.3)',
        transition: 'all 0.2s ease',
        ...style,
      }}
      className={cn(
        hover && 'hover:cursor-pointer',
        className,
      )}
      {...props}
    >
      {children}
    </div>
  )
)
Card.displayName = 'Card'

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('mb-3 flex items-center justify-between', className)} {...props} />
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return (
    <p
      className={cn('text-xs font-semibold uppercase tracking-wider', className)}
      style={{ color: 'var(--bw-text-muted)' }}
      {...props}
    />
  )
}
