'use client'

import React, { useState } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts'
import { getAqiInfo, formatAqiDisplay } from '@/lib/utils/aqi'
import { AlertCircle, Clock, BarChart3 } from 'lucide-react'

export interface TrendPoint {
  date: string
  timestampUtc?: string
  timestampLocal?: string
  value?: number | null
  aqi?: number | null
  pm25?: number | null
  pm10?: number | null
  no2?: number | null
  [key: string]: any
}

export interface HistoricalTrendResponse {
  stationId?: number
  stationName?: string
  range?: '24h' | '7d' | '14d'
  pollutant?: string
  unit?: string
  status?: 'valid' | 'insufficient_data'
  points?: TrendPoint[]
  availablePointsCount?: number
  message?: string
}

export interface AqiTrendChartProps {
  data: TrendPoint[] | HistoricalTrendResponse | null
  stationName?: string
  range?: '24h' | '7d' | '14d'
  onRangeChange?: (range: '24h' | '7d' | '14d') => void
  pollutant?: string
  onPollutantChange?: (pollutant: string) => void
  availablePollutants?: string[]
  loading?: boolean
}

const POLLUTANT_OPTIONS = [
  { id: 'aqi', label: 'CPCB AQI', defaultUnit: 'AQI' },
  { id: 'pm25', label: 'PM2.5', defaultUnit: 'µg/m³' },
  { id: 'pm10', label: 'PM10', defaultUnit: 'µg/m³' },
  { id: 'no2', label: 'NO2', defaultUnit: 'ppb' },
  { id: 'so2', label: 'SO2', defaultUnit: 'ppb' },
  { id: 'co', label: 'CO', defaultUnit: 'mg/m³' },
  { id: 'o3', label: 'O3', defaultUnit: 'ppb' },
]

function CustomTooltip({
  active,
  payload,
  label,
  unit,
  metric,
}: {
  active?: boolean
  payload?: Array<{ value: number; dataKey: string; payload: TrendPoint }>
  label?: string
  unit: string
  metric: string
}) {
  if (!active || !payload?.length) return null
  const point = payload[0]?.payload
  const rawVal = payload[0]?.value

  if (rawVal === undefined || rawVal === null || isNaN(rawVal)) {
    return (
      <div
        className="rounded-xl px-3 py-2 text-xs shadow-xl"
        style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
      >
        <p className="font-semibold" style={{ color: 'var(--bw-text)' }}>
          {label} (IST)
        </p>
        <p className="text-amber-400 mt-0.5">No observation recorded (data gap)</p>
      </div>
    )
  }

  const aqiEquivalent = metric === 'aqi' ? rawVal : point?.aqi ?? null
  const aqiInfo =
    aqiEquivalent !== null && aqiEquivalent !== undefined
      ? getAqiInfo(aqiEquivalent, (point as any)?.category)
      : null

  return (
    <div
      className="rounded-xl px-3.5 py-2.5 text-xs shadow-xl backdrop-blur-md"
      style={{
        background: 'rgba(15, 23, 42, 0.95)',
        border: '1px solid var(--bw-border)',
        boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
      }}
    >
      <div className="flex items-center gap-1.5 mb-1.5 pb-1 border-b border-white/10">
        <Clock className="w-3 h-3 text-cyan-400" />
        <p className="font-semibold" style={{ color: 'var(--bw-text)' }}>
          {point?.timestampLocal || label} IST
        </p>
      </div>

      <div className="flex items-baseline justify-between gap-4">
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
          {metric.toUpperCase()}:
        </span>
        <span className="text-sm font-extrabold text-white">
          {rawVal} <span className="text-[10px] font-normal text-slate-400">{unit}</span>
        </span>
      </div>

      {aqiInfo && (
        <div className="mt-1 flex items-center justify-between gap-3 text-[10px]">
          <span className="text-slate-400">Category:</span>
          <span className="font-bold px-1.5 py-0.5 rounded" style={{ color: aqiInfo.hex, background: `${aqiInfo.hex}15` }}>
            {aqiInfo.label} ({formatAqiDisplay(aqiEquivalent, aqiInfo.category)})
          </span>
        </div>
      )}
    </div>
  )
}

export function AqiTrendChart({
  data,
  stationName,
  range = '14d',
  onRangeChange,
  pollutant = 'pm25',
  onPollutantChange,
  availablePollutants,
  loading = false,
}: AqiTrendChartProps) {
  // Normalize input data
  let rawPoints: TrendPoint[] = []
  let unit = POLLUTANT_OPTIONS.find((opt) => opt.id === pollutant)?.defaultUnit || 'µg/m³'
  let isInsufficient = false
  let statusMessage: string | undefined

  if (Array.isArray(data)) {
    rawPoints = data
    unit = POLLUTANT_OPTIONS.find((opt) => opt.id === pollutant)?.defaultUnit || (pollutant === 'aqi' ? 'AQI' : 'µg/m³')
  } else if (data && typeof data === 'object') {
    rawPoints = data.points || []
    unit = data.unit || POLLUTANT_OPTIONS.find((opt) => opt.id === pollutant)?.defaultUnit || (pollutant === 'aqi' ? 'AQI' : 'µg/m³')
    isInsufficient = data.status === 'insufficient_data' || rawPoints.length === 0
    statusMessage = data.message
  }

  // Normalize points: Ensure point.value and point.aqi are populated
  const activeMetricKey = pollutant === 'aqi' ? 'aqi' : 'value'
  const points: TrendPoint[] = rawPoints.map((p) => {
    const metricVal = p.value !== undefined ? p.value : (p[pollutant] !== undefined ? p[pollutant] : null)
    const aqiVal = p.aqi !== undefined ? p.aqi : (pollutant === 'aqi' ? metricVal : null)
    return {
      ...p,
      value: metricVal,
      [pollutant]: p[pollutant] !== undefined ? p[pollutant] : metricVal,
      aqi: aqiVal,
    }
  })

  // Filter valid points (genuine observations)
  const validPointsCount = points.filter((p) => {
    const val = p[activeMetricKey]
    return val !== null && val !== undefined && !isNaN(val)
  }).length

  const hasData = !loading && !isInsufficient && points.length > 0 && validPointsCount > 0

  // Filter available pollutant pill options if station provides specific sensors
  const displayedPollutants = POLLUTANT_OPTIONS.filter((opt) => {
    if (opt.id === 'aqi') return true
    if (!availablePollutants || availablePollutants.length === 0) return true
    return availablePollutants.includes(opt.id)
  })

  // Color selection
  const strokeColor = pollutant === 'aqi' ? '#D4FF24' : '#00F0FF'
  const gradientId = `trendGrad_${pollutant}_${range}`
  const rangeDisplay = range === '24h' ? '24 Hours' : range === '14d' ? '14 Days' : '7 Days'

  return (
    <div className="flex flex-col h-full gap-3">
      {/* Chart Controls Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Time Range Selector */}
        <div
          className="inline-flex rounded-xl p-1 gap-1"
          style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
        >
          {(['24h', '7d', '14d'] as const).map((r) => (
            <button
              key={r}
              onClick={() => onRangeChange?.(r)}
              className="px-2.5 py-1 text-xs font-semibold rounded-lg transition-all cursor-pointer"
              style={{
                background: range === r ? 'var(--bw-primary)' : 'transparent',
                color: range === r ? '#fff' : 'var(--bw-text-muted)',
                boxShadow: range === r ? '0 0 10px var(--bw-glow)' : 'none',
              }}
            >
              {r === '24h' ? '24 Hours' : r === '7d' ? '7 Days' : '14 Days'}
            </button>
          ))}
        </div>

        {/* Pollutant Selector */}
        <div className="flex flex-wrap items-center gap-1">
          {displayedPollutants.map((p) => {
            const isSelected = pollutant === p.id
            return (
              <button
                key={p.id}
                onClick={() => onPollutantChange?.(p.id)}
                className="px-2 py-0.5 text-[11px] font-bold uppercase rounded-lg transition-all cursor-pointer"
                style={{
                  background: isSelected ? 'rgba(0, 240, 255, 0.15)' : 'var(--bw-surface-2)',
                  border: isSelected ? '1px solid #00F0FF' : '1px solid var(--bw-border)',
                  color: isSelected ? '#00F0FF' : 'var(--bw-text-subtle)',
                }}
              >
                {p.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Chart Canvas / States */}
      <div className="flex-1 min-h-[190px] relative">
        {loading ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <div
              className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin"
              style={{ borderColor: 'var(--bw-primary)', borderTopColor: 'transparent' }}
            />
            <span className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
              Retrieving verified statutory historical aggregates...
            </span>
          </div>
        ) : !hasData ? (
          <div
            className="h-full min-h-[190px] rounded-xl flex flex-col items-center justify-center p-6 text-center gap-2.5"
            style={{ background: 'var(--bw-surface-2)', border: '1px dashed var(--bw-border)' }}
          >
            <AlertCircle className="w-6 h-6 text-amber-400 opacity-90" />
            <div className="space-y-1">
              <p className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                No Verified Historical Observations Recorded
              </p>
              <div className="inline-flex flex-wrap items-center justify-center gap-2 text-[11px] font-mono text-slate-300">
                <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700">Station: {stationName || 'Selected Station'}</span>
                <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700">Metric: {pollutant.toUpperCase()} ({unit})</span>
                <span className="px-2 py-0.5 rounded bg-slate-800/80 border border-slate-700">Window: {rangeDisplay}</span>
              </div>
            </div>
            <p className="text-[11px] max-w-md leading-relaxed" style={{ color: 'var(--bw-text-subtle)' }}>
              {statusMessage || `No statutory continuous sensor aggregates are available from the central monitoring network for this station during the selected ${rangeDisplay}.`}
            </p>
            <p className="text-[10px] text-slate-400 max-w-sm italic">
              BreatheWise enforces strict data integrity: missing observations are never synthetically simulated or interpolated.
            </p>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height={210} minHeight={190}>
            <AreaChart data={points} margin={{ top: 8, right: 8, left: -20, bottom: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={0.35} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.07)" vertical={false} />
              <XAxis
                dataKey="date"
                tick={{ fill: 'var(--bw-text-subtle)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fill: 'var(--bw-text-subtle)', fontSize: 10 }}
                tickLine={false}
                axisLine={false}
              />
              <Tooltip
                content={
                  <CustomTooltip
                    unit={unit}
                    metric={pollutant}
                  />
                }
              />
              <Area
                type="monotone"
                dataKey={activeMetricKey}
                stroke={strokeColor}
                strokeWidth={2.5}
                fill={`url(#${gradientId})`}
                connectNulls={false}
                dot={{ r: 3.5, fill: strokeColor, stroke: 'var(--bw-surface-1)', strokeWidth: 1.5 }}
                activeDot={{ r: 6, fill: strokeColor, stroke: 'var(--bw-surface-1)', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Chart Footer Indicator */}
      <div className="flex flex-wrap items-center justify-between text-[10px] pt-1 gap-2" style={{ color: 'var(--bw-text-subtle)' }}>
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          <span>Honest Data Reporting: Gaps indicate genuine sensor maintenance or offline periods.</span>
        </div>
        <span>Timezone: Asia/Kolkata (IST)</span>
      </div>
    </div>
  )
}
