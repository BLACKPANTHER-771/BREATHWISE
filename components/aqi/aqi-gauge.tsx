"use client"
import { useMemo } from 'react'
import { getAqiInfo, formatAqiDisplay } from '@/lib/utils/aqi'

interface AqiGaugeProps {
  aqi:          number | null
  category?:    string
  size?:        number
  strokeWidth?: number
}

export function AqiGauge({ aqi, category, size = 180, strokeWidth = 11 }: AqiGaugeProps) {
  const { label, hex } = getAqiInfo(aqi, category)
  const displayVal     = formatAqiDisplay(aqi, category)
  const cx             = size / 2
  const cy             = size / 2
  const radius         = (size - strokeWidth * 2) / 2 - 4
  const circumference  = 2 * Math.PI * radius
  const arcLen         = circumference * 0.75
  const valueArc       = label === 'Insufficient Data' || aqi === null ? 0 : Math.min(aqi / 500, 1) * arcLen

  return useMemo(() => (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }}>
      <svg
        width={size} height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="overflow-visible"
        aria-label={`AQI ${displayVal} — ${label}`}
        role="img"
      >
        <defs>
          <filter id="glow-gauge">
            <feGaussianBlur stdDeviation="3" result="coloredBlur"/>
            <feMerge><feMergeNode in="coloredBlur"/><feMergeNode in="SourceGraphic"/></feMerge>
          </filter>
        </defs>
        {/* Track */}
        <circle
          cx={cx} cy={cy} r={radius}
          fill="none"
          stroke="var(--bw-surface-3)"
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${arcLen} ${circumference - arcLen}`}
          transform={`rotate(135 ${cx} ${cy})`}
        />
        {/* Value arc */}
        <circle
          cx={cx} cy={cy} r={radius}
          fill="none"
          stroke={hex}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={`${valueArc} ${circumference - valueArc}`}
          transform={`rotate(135 ${cx} ${cy})`}
          filter="url(#glow-gauge)"
          style={{ transition: 'stroke-dasharray 0.8s cubic-bezier(0.4,0,0.2,1)' }}
        />
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-bold leading-none tracking-tight" style={{ color: hex }}>{displayVal}</span>
        <span className="text-xs mt-1 font-medium tracking-widest uppercase" style={{ color: 'var(--bw-text-subtle)' }}>AQI</span>
        <span
          className="mt-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold"
          style={{ color: hex, background: `${hex}20`, border: `1px solid ${hex}40` }}
        >
          {label}
        </span>
      </div>
    </div>
  // eslint-disable-next-line react-hooks/exhaustive-deps
  ), [aqi, size, strokeWidth])
}
