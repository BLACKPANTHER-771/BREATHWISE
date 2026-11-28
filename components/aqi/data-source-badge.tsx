'use client'

import { useState, useEffect } from 'react'
import type { DataSourceLabel } from '@/lib/types'

interface DataSourceBadgeProps {
  label: DataSourceLabel
  source: string
  fetchedAt: string
}

export function DataSourceBadge({ label, source, fetchedAt }: DataSourceBadgeProps) {
  // Two-pass client mount state guarantees 100% matching SSR HTML before dynamic relative clock deltas render
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    setMounted(true)
  }, [])

  const configs: Record<
    DataSourceLabel,
    { text: string; color: string; bg: string; border: string; animate: boolean }
  > = {
    observed: { text: 'Live', color: '#10B981', bg: 'rgba(16,185,129,0.1)', border: 'rgba(16,185,129,0.4)', animate: true },
    forecast: { text: 'Forecast', color: '#F59E0B', bg: 'rgba(245,158,11,0.1)', border: 'rgba(245,158,11,0.4)', animate: false },
    stale: { text: 'Stale', color: '#F97316', bg: 'rgba(249,115,22,0.1)', border: 'rgba(249,115,22,0.4)', animate: false },
    unavailable: { text: 'Offline', color: 'var(--bw-text-subtle)', bg: 'var(--bw-surface-2)', border: 'var(--bw-border)', animate: false },
  }
  const cfg = configs[label]

  return (
    <div className="flex items-center gap-2">
      <span
        className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold"
        style={{ color: cfg.color, background: cfg.bg, border: `1px solid ${cfg.border}` }}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${cfg.animate ? 'animate-pulse' : ''}`}
          style={{ background: cfg.color }}
        />
        {cfg.text}
      </span>
      <span className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
        {source}
        {mounted && fetchedAt ? ` · ${fetchedAt}` : ''}
      </span>
    </div>
  )
}
