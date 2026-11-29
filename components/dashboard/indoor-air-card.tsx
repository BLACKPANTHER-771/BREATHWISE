import { useState } from 'react'
import { Home, CheckCircle, Lightbulb, Info, SlidersHorizontal, ArrowRight, ChevronDown, ChevronUp, BookOpen } from 'lucide-react'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { AQI_INFO } from '@/lib/utils/aqi'
import type { AqiCategory } from '@/lib/types'
import { INDOOR_MODEL_CITATIONS, type ModelSourceCitation } from '@/lib/personalization/indoor-model'

export interface IndoorAirCardProps {
  status?: 'unconfigured' | 'incomplete_outdoor_data' | 'modeled' | 'sensor_measured'
  pm25?: number | null
  category?: AqiCategory | null
  tip?: string
  purifierOn?: boolean
  hasHardwareSensor?: boolean
  sensorName?: string
  assumption?: string
  roomName?: string
  isDemo?: boolean
  outdoorStationName?: string
  outdoorTimestamp?: string
  citations?: ModelSourceCitation[]
  onConfigureClick?: () => void
}

export function IndoorAirCard({
  status: explicitStatus,
  pm25,
  category,
  tip,
  purifierOn = false,
  hasHardwareSensor = false,
  sensorName,
  assumption,
  roomName,
  isDemo = false,
  outdoorStationName,
  outdoorTimestamp,
  citations = INDOOR_MODEL_CITATIONS,
  onConfigureClick,
}: IndoorAirCardProps) {
  const [showCitations, setShowCitations] = useState(false)

  // Determine effective status with strict fallback
  const effectiveStatus = explicitStatus ?? (
    hasHardwareSensor
      ? 'sensor_measured'
      : (pm25 === null || pm25 === undefined)
        ? 'unconfigured'
        : 'modeled'
  )

  const isUnconfigured = effectiveStatus === 'unconfigured'
  const isIncompleteData = effectiveStatus === 'incomplete_outdoor_data'
  const isModeled = effectiveStatus === 'modeled'
  const isSensor = effectiveStatus === 'sensor_measured'

  const info = category && AQI_INFO[category] ? AQI_INFO[category] : {
    label: isUnconfigured ? 'Unconfigured' : isIncompleteData ? 'Pending Data' : 'Estimated',
    hex: '#94A3B8',
    bg: 'rgba(148, 163, 184, 0.1)',
  }

  const defaultAssumption = isUnconfigured
    ? 'Indoor estimate not configured. Add room dimensions and air purifier specs in MyHome to enable deterministic mass-balance modeling. No hardware sensor paired.'
    : isIncompleteData
      ? 'Outdoor station observation is unavailable or older than 24 hours. Physical indoor infiltration cannot be modeled without ambient baseline.'
      : 'Modeled estimate assuming mass-balance infiltration and mechanical filtration. Purely a physical model, not an official CPCB station reading.'

  const handleConfigureClick = (e: React.MouseEvent) => {
    if (onConfigureClick) {
      e.preventDefault()
      onConfigureClick()
      return
    }
    const myHomeEl = document.getElementById('my-home')
    if (myHomeEl) {
      e.preventDefault()
      myHomeEl.scrollIntoView({ behavior: 'smooth' })
    }
  }

  return (
    <Card className="flex flex-col gap-4">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Home className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
          <CardTitle>Indoor Air Quality</CardTitle>
        </div>
        <p className="text-xs text-sky-300 font-medium mt-0.5">
          Audit rooms to calculate personal indoor PM2.5 infiltration and protection levels.
        </p>
        <div className="flex items-center gap-1.5 flex-wrap">
          {isDemo && (
            <span
              className="text-[10px] font-semibold rounded-full px-2 py-0.5 border"
              style={{
                color: '#C084FC',
                background: 'rgba(192,132,252,0.12)',
                borderColor: 'rgba(192,132,252,0.35)',
              }}
            >
              Demo Template
            </span>
          )}

          {isUnconfigured && (
            <span
              className="text-[10px] font-semibold rounded-full px-2 py-0.5 border"
              style={{
                color: '#F59E0B',
                background: 'rgba(245,158,11,0.1)',
                borderColor: 'rgba(245,158,11,0.3)',
              }}
            >
              Indoor estimate not configured
            </span>
          )}

          {isIncompleteData && (
            <span
              className="text-[10px] font-semibold rounded-full px-2 py-0.5 border"
              style={{
                color: '#94A3B8',
                background: 'rgba(148,163,184,0.1)',
                borderColor: 'rgba(148,163,184,0.3)',
              }}
            >
              Awaiting Outdoor Data
            </span>
          )}

          {isModeled && (
            <span
              className="text-[10px] font-semibold rounded-full px-2 py-0.5 border"
              style={{
                color: '#F59E0B',
                background: 'rgba(245,158,11,0.1)',
                borderColor: 'rgba(245,158,11,0.3)',
              }}
            >
              Modeled Estimate
            </span>
          )}

          {isSensor && (
            <span
              className="text-[10px] font-semibold rounded-full px-2 py-0.5 border"
              style={{
                color: '#10B981',
                background: 'rgba(16,185,129,0.1)',
                borderColor: 'rgba(16,185,129,0.3)',
              }}
            >
              Sensor: {sensorName || 'Verified'}
            </span>
          )}

          {!isUnconfigured && purifierOn && (
            <span
              className="text-[10px] font-semibold rounded-full px-2 py-0.5"
              style={{ color: '#10B981', background: 'rgba(16,185,129,0.1)', border: '1px solid rgba(16,185,129,0.3)' }}
            >
              Purifier Active
            </span>
          )}
        </div>
      </CardHeader>

      {/* Main Reading / Status Display: Prominently states Estimated Indoor PM2.5 in µg/m³ */}
      {isUnconfigured ? (
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl shrink-0"
            style={{ background: 'rgba(245, 158, 11, 0.1)', border: '1px solid rgba(245, 158, 11, 0.2)' }}
          >
            <SlidersHorizontal className="h-6 w-6 text-amber-400" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <p className="text-xl font-bold text-slate-200">Not Configured</p>
              <span className="text-[10px] text-slate-400 font-medium">Setup Required</span>
            </div>
            <p className="text-sm font-medium" style={{ color: 'var(--bw-text-muted)' }}>
              Estimated Indoor PM2.5: <span className="font-bold text-slate-400">-- µg/m³</span>
            </p>
          </div>
        </div>
      ) : isIncompleteData ? (
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl shrink-0"
            style={{ background: 'rgba(148, 163, 184, 0.1)', border: '1px solid rgba(148, 163, 184, 0.2)' }}
          >
            <Info className="h-6 w-6 text-slate-400" />
          </div>
          <div>
            <div className="flex items-baseline gap-2">
              <p className="text-xl font-bold text-slate-300">Pending Baseline</p>
              <span className="text-[10px] text-slate-400 font-medium">Awaiting Station Data</span>
            </div>
            <p className="text-sm font-medium" style={{ color: 'var(--bw-text-muted)' }}>
              Estimated Indoor PM2.5: <span className="font-bold text-slate-400">-- µg/m³</span>
            </p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <div
            className="flex h-12 w-12 items-center justify-center rounded-2xl shrink-0"
            style={{ background: info.bg }}
          >
            <CheckCircle className="h-6 w-6" style={{ color: info.hex }} />
          </div>
          <div>
            <div className="flex items-baseline gap-2 flex-wrap">
              <p className="text-2xl font-bold tracking-tight" style={{ color: info.hex }}>
                {pm25} <span className="text-sm font-normal text-slate-400">µg/m³</span>
              </p>
              <span className="text-xs font-semibold px-2 py-0.5 rounded" style={{ background: info.bg, color: info.hex }}>
                {info.label} Tier
              </span>
            </div>
            <p className="text-xs font-medium mt-0.5" style={{ color: 'var(--bw-text-muted)' }}>
              {isSensor ? 'Hardware Sensor Reading' : `Estimated Indoor PM2.5${roomName ? ` • ${roomName}` : ''}`}
            </p>
          </div>
        </div>
      )}

      {/* Outdoor Station Baseline Context */}
      {outdoorStationName && (
        <div className="text-[11px] px-3 py-1.5 rounded-lg flex items-center justify-between" style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}>
          <span style={{ color: 'var(--bw-text-muted)' }}>Outdoor Baseline Station:</span>
          <span className="font-medium text-slate-300 truncate max-w-[200px]" title={outdoorStationName}>{outdoorStationName}</span>
        </div>
      )}

      {/* Tip / Guidance Banner */}
      <div
        className="flex items-start gap-2 rounded-xl p-3"
        style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
      >
        <Lightbulb className="h-3.5 w-3.5 mt-0.5 shrink-0" style={{ color: isUnconfigured ? '#F59E0B' : '#38BDF8' }} />
        <p className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
          {tip || (isUnconfigured
            ? 'Configure your room volume and air purifier in MyHome to enable deterministic indoor PM2.5 modeling.'
            : 'Keep doors and windows sealed during peak ambient pollution to reduce fine particulate infiltration.')}
        </p>
      </div>

      {/* Action CTA for unconfigured state */}
      {isUnconfigured && (
        <a
          href="/my-home"
          onClick={handleConfigureClick}
          className="flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer"
          style={{
            background: 'rgba(245, 158, 11, 0.12)',
            border: '1px solid rgba(245, 158, 11, 0.3)',
            color: '#F59E0B',
          }}
        >
          <span>Configure Room &amp; Purifier</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </a>
      )}

      {/* Assumption Footnote & Citations Expander */}
      <div className="pt-1 border-t border-white/5 space-y-1.5">
        <div className="flex items-start gap-1.5 text-[10px] text-slate-500">
          <Info className="h-3 w-3 shrink-0 mt-0.5 text-slate-400" />
          <p className="leading-tight">{assumption || defaultAssumption}</p>
        </div>

        {isModeled && (
          <div>
            <button
              type="button"
              onClick={() => setShowCitations((s) => !s)}
              className="flex items-center gap-1 text-[10px] font-semibold text-amber-400 hover:text-amber-300 transition-colors cursor-pointer"
            >
              <BookOpen className="h-3 w-3" />
              <span>{showCitations ? 'Hide Model Assumptions & Citations' : 'View Model Assumptions & Scientific Citations'}</span>
              {showCitations ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
            </button>

            {showCitations && (
              <div className="mt-2 p-2.5 rounded-xl text-[10px] space-y-2 bg-neutral-900/90 border border-neutral-800 text-slate-300">
                <p className="font-semibold text-amber-300">Mass-Balance Model Qualification &amp; Source References:</p>
                {citations.map((c, idx) => (
                  <div key={idx} className="border-b border-neutral-800 pb-1.5 last:border-0 last:pb-0">
                    <span className="font-bold text-slate-200 block">{c.parameter}: {String(c.assumedValue)}</span>
                    <span className="text-slate-400 block italic">Source: {c.sourceReference}</span>
                    <span className="text-slate-500 block">{c.qualification}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  )
}
