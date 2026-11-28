"use client"
import type { LucideIcon } from 'lucide-react'

interface PageSkeletonProps {
  title:       string
  description: string
  Icon:        LucideIcon
  phase?:      string
}

export function PageSkeleton({ title, description, Icon, phase = '3' }: PageSkeletonProps) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-6 text-center px-4">
      <div
        className="flex h-20 w-20 items-center justify-center rounded-3xl"
        style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
      >
        <Icon className="h-10 w-10" style={{ color: 'var(--bw-primary)' }} />
      </div>
      <div>
        <h1 className="text-2xl font-bold" style={{ color: 'var(--bw-text)' }}>{title}</h1>
        <p className="mt-2 max-w-md" style={{ color: 'var(--bw-text-muted)' }}>{description}</p>
      </div>
      <div className="flex flex-wrap gap-3 justify-center">
        {[0, 1, 2].map((i) => (
          <div
            key={i}
            className="h-24 w-56 rounded-2xl animate-pulse"
            style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
          />
        ))}
      </div>
      <p className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>
        This section is built in Phase {phase}.
      </p>
    </div>
  )
}
