'use client'

import React, { useState, useEffect } from 'react'
import {
  MapPin,
  Clock,
  Radio,
  ExternalLink,
  X,
  AlertTriangle,
  Info,
  CheckCircle2,
  Calendar,
  Sparkles,
  ShieldAlert,
  ChevronDown,
} from 'lucide-react'
import { AqiGauge } from '@/components/aqi/aqi-gauge'
import { minutesAgo } from '@/lib/utils'
import { getAqiInfo } from '@/lib/utils/aqi'

export interface StationData {
  id: string
  openAqId: number
  name: string
  city: string
  country?: string
  provider: string
  coordinates: {
    latitude: number
    longitude: number
  }
  isActive: boolean
  freshness?: 'active' | 'stale' | 'never_reported' | 'unavailable'
  lastReportedUtc: string | null
  lastReportedLocal: string | null
  availableSensors: string[]
}

export interface StationObservation {
  station: {
    id: number
    name: string
    coordinates: {
      latitude: number
      longitude: number
    }
  }
  cpcbAqi: {
    aqi: number | null
    category: string
    dominantPollutant: string
    status: 'valid' | 'insufficient_data'
    reason?: string
    methodology: string
  }
  pollutants: Array<{
    name: string
    value: number
    unit: string
    sensorId?: number
    observedAtUtc?: string
  }>
  stalePollutants?: Array<{
    name: string
    value: number
    unit: string
    sensorId?: number
    observedAtUtc?: string
  }>
  observedAtUtc: string | null
  observedAtLocal: string | null
  fetchedAtUtc: string
  dataLabel: string
  sourceAttribution: string
}

interface StationPanelProps {
  station: StationData | null
  observation: StationObservation | null
  loading: boolean
  onClose?: () => void
  onPlanCleanRoute?: () => void
  isMobileDrawer?: boolean
}

export function StationPanel({
  station,
  observation,
  loading,
  onClose,
  onPlanCleanRoute,
  isMobileDrawer = false,
}: StationPanelProps) {
  const [forecastData, setForecastData] = useState<{
    status: 'active' | 'stale' | 'no_forecast'
    cycleAnchorAt?: string
    disclaimer?: string
  } | null>(null)

  useEffect(() => {
    if (!station) {
      setForecastData(null)
      return
    }
    fetch(`/api/aqi/forecast?stationId=${encodeURIComponent(station.id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d) setForecastData(d)
        else setForecastData({ status: 'no_forecast' })
      })
      .catch(() => setForecastData({ status: 'no_forecast' }))
  }, [station])

  if (!station) {
    return (
      <div
        className="p-6 rounded-2xl flex flex-col items-center justify-center text-center text-xs"
        style={{
          background: 'var(--bw-surface-1)',
          border: '1px solid var(--bw-border)',
          color: 'var(--bw-text-muted)',
          minHeight: '280px',
        }}
      >
        <MapPin className="h-8 w-8 mb-2 opacity-40" style={{ color: 'var(--bw-primary)' }} />
        <p className="font-semibold text-sm" style={{ color: 'var(--bw-text)' }}>
          No Station Selected in Current View
        </p>
        <p className="text-xs mt-1" style={{ color: 'var(--bw-text-subtle)' }}>
          Pan or zoom the map to explore nearby statutory CAAQMS monitoring stations across India or click any marker.
        </p>
      </div>
    )
  }

  const isOfficialCpcb = observation?.cpcbAqi?.status === 'valid'
  const rawCat = observation?.cpcbAqi?.category
  const effectiveCat = isOfficialCpcb ? rawCat : 'insufficient-data'
  const aqiValue = isOfficialCpcb ? (observation?.cpcbAqi?.aqi ?? 0) : null
  const aqiInfo = getAqiInfo(aqiValue, effectiveCat)
  const isStale = station.freshness === 'stale' || station.freshness === 'never_reported'
  const isReporting = station.isActive && !isStale
  const activePollutantsCount = observation?.pollutants?.length ?? 0

  // Format observation timestamp in Asia/Kolkata
  const formatIstTime = (utcStr?: string | null, localStr?: string | null) => {
    if (localStr) return localStr
    if (!utcStr) return 'Recent'
    try {
      const d = new Date(utcStr)
      return d.toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: true,
      })
    } catch {
      return utcStr
    }
  }

  const formattedIstTimestamp = formatIstTime(
    observation?.observedAtUtc || station.lastReportedUtc,
    observation?.observedAtLocal || station.lastReportedLocal
  )

  return (
    <div
      className={`flex flex-col gap-4 rounded-2xl ${
        isMobileDrawer
          ? 'w-full max-h-[85vh] overflow-y-auto p-4 pb-8'
          : 'p-5 w-full overflow-hidden'
      }`}
      style={{
        background: 'var(--bw-surface-1)',
        border: '1px solid var(--bw-border)',
        boxShadow: '0 8px 32px rgba(0,0,0,0.4)',
      }}
    >
      {/* Mobile Drawer Pull Indicator */}
      {isMobileDrawer && (
        <div className="flex justify-center -mt-1 pb-1">
          <div className="w-10 h-1 rounded-full bg-slate-700" />
        </div>
      )}

      {/* Header with Station Name, City, Agency, and Close Button */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col">
          <div className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ background: isReporting ? '#10B981' : '#64748B' }}
            />
            <span
              className="text-[10px] font-semibold tracking-wider uppercase"
              style={{ color: 'var(--bw-text-subtle)' }}
            >
              {station.city || 'Delhi NCR'} {station.country ? `· ${station.country}` : ''}
            </span>
          </div>
          <h3
            className="text-base sm:text-lg font-bold leading-snug mt-0.5"
            style={{ color: 'var(--bw-text)' }}
          >
            {station.name}
          </h3>
          <p className="text-[11px] font-medium text-sky-300 mt-0.5">
            View live pollutant concentrations and compliance status for the selected station.
          </p>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--bw-text-muted)' }}>
            Agency: <span className="font-semibold text-slate-200">{station.provider}</span> · ID: <span className="font-mono text-cyan-400">{station.openAqId}</span>
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="text-[9px] font-bold px-2 py-0.5 rounded-full"
            style={{
              background: isReporting ? 'rgba(16,185,129,0.12)' : 'rgba(100,116,139,0.15)',
              color: isReporting ? '#10B981' : '#94A3B8',
              border: `1px solid ${isReporting ? 'rgba(16,185,129,0.25)' : 'rgba(100,116,139,0.3)'}`,
            }}
          >
            {isReporting ? 'Active Station' : 'Stale / Offline'}
          </span>
          {onClose && (
            <button
              onClick={onClose}
              className="p-1 rounded-lg hover:opacity-80 transition cursor-pointer"
              style={{ background: 'var(--bw-surface-2)', color: 'var(--bw-text-subtle)' }}
              aria-label="Close station details"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Archival Notice Banner when station has no fresh telemetry */}
      {!isReporting && (
        <div className="p-2.5 rounded-xl text-xs flex items-start gap-2 bg-amber-950/20 border border-amber-800/40 text-amber-200">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" />
          <div className="leading-snug">
            <strong className="text-amber-300">Archival Station Notice:</strong> No live telemetry reported in the last 24 hours. Showing last recorded measurements for historical reference.
          </div>
        </div>
      )}

      {/* Plan Clean Route CTA (Integration) */}
      {onPlanCleanRoute && (
        <button
          onClick={onPlanCleanRoute}
          className="w-full py-2 px-3 rounded-xl text-xs font-bold transition flex items-center justify-center gap-2 cursor-pointer shadow-md"
          style={{
            background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(0, 240, 255, 0.15))',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            color: '#10B981',
          }}
        >
          <Sparkles className="h-3.5 w-3.5" />
          <span>Plan Clean-Air Route from this area</span>
        </button>
      )}

      {loading ? (
        <div className="py-12 flex flex-col items-center justify-center gap-2">
          <div
            className="w-6 h-6 border-2 border-t-transparent rounded-full animate-spin"
            style={{ borderColor: 'var(--bw-primary)', borderTopColor: 'transparent' }}
          />
          <p className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
            Retrieving verified OpenAQ observations...
          </p>
        </div>
      ) : observation ? (
        <>
          {/* CPCB AQI Gauge & Dominant Pollutant Card */}
          <div
            className="p-4 rounded-xl flex flex-col sm:flex-row items-center justify-around gap-4"
            style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
          >
            <div className="flex flex-col items-center">
              <span
                className="text-[10px] font-bold uppercase tracking-wider mb-1"
                style={{ color: 'var(--bw-text-subtle)' }}
              >
                Indian CPCB NAQI
              </span>
              <AqiGauge aqi={aqiValue} category={effectiveCat} size={140} strokeWidth={10} />
            </div>

            <div className="flex flex-col gap-2 text-center sm:text-left">
              <div>
                <span className="text-[10px] uppercase font-semibold" style={{ color: 'var(--bw-text-subtle)' }}>
                  Dominant Pollutant
                </span>
                <p className="text-xl font-bold uppercase tracking-tight" style={{ color: aqiInfo.hex }}>
                  {observation.cpcbAqi?.dominantPollutant || 'N/A'}
                </p>
              </div>

              <div>
                <span className="text-[10px] uppercase font-semibold" style={{ color: 'var(--bw-text-subtle)' }}>
                  Calculation Standard
                </span>
                <div className="flex items-center gap-1.5 justify-center sm:justify-start">
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded ${
                      isOfficialCpcb
                        ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                    }`}
                  >
                    {isOfficialCpcb ? 'Official 3+ Pollutant Standard' : 'Single-Pollutant Sub-Index'}
                  </span>
                </div>
              </div>

              <div className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                <span>Observed: <strong className="text-slate-200">{formattedIstTimestamp}</strong> IST</span>
              </div>
            </div>
          </div>

          {/* CPCB Completeness Rule Banner */}
          {!isOfficialCpcb && (
            <div
              className="p-3 rounded-xl flex items-start gap-2.5 text-[11px] leading-relaxed"
              style={{
                background: 'rgba(234, 179, 8, 0.08)',
                border: '1px solid rgba(234, 179, 8, 0.25)',
                color: '#EAB308',
              }}
            >
              <Info className="h-4 w-4 shrink-0 mt-0.5" />
              <div>
                <strong className="font-semibold block mb-0.5">CPCB Completeness Rule Notice:</strong>
                Official 24-hr CPCB NAQI requires continuous data for at least 3 criteria pollutants (with at least one being PM2.5 or PM10). This station currently provides {activePollutantsCount} active parameter{activePollutantsCount !== 1 ? 's' : ''}, so this reading represents a single-pollutant sub-index.
              </div>
            </div>
          )}

          {/* Monitored Pollutants Grid with Units */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold" style={{ color: 'var(--bw-text-muted)' }}>
                Individual Pollutant Concentrations
              </span>
              <span className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                {observation.pollutants.length} active sensor{observation.pollutants.length !== 1 ? 's' : ''}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {observation.pollutants.map((p) => (
                <div
                  key={p.name}
                  className="p-2.5 rounded-xl flex flex-col justify-between"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                  }}
                >
                  <span
                    className="text-[10px] font-bold uppercase tracking-wider"
                    style={{ color: 'var(--bw-text-subtle)' }}
                  >
                    {p.name}
                  </span>
                  <div className="mt-1 flex items-baseline gap-1">
                    <span className="text-base font-extrabold leading-tight" style={{ color: 'var(--bw-text)' }}>
                      {p.value}
                    </span>
                    <span className="text-[9px] font-normal" style={{ color: 'var(--bw-text-muted)' }}>
                      {p.unit}
                    </span>
                  </div>
                  {p.sensorId && (
                    <span className="text-[9px] font-mono text-slate-500 mt-1">
                      Sensor #{p.sensorId}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Stale sensor deduplication alert */}
          {observation.stalePollutants && observation.stalePollutants.length > 0 && (
            <div
              className="p-2.5 rounded-xl flex items-start gap-2 text-[10px]"
              style={{
                background: 'rgba(234, 179, 8, 0.08)',
                border: '1px solid rgba(234, 179, 8, 0.25)',
                color: '#EAB308',
              }}
            >
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
              <span>
                {observation.stalePollutants.length} legacy sensor reading{observation.stalePollutants.length !== 1 ? 's' : ''} older than 24 hours excluded from live CPCB calculations.
              </span>
            </div>
          )}

          {/* 120-Hour Atmospheric Forecast Model Intelligence */}
          <div
            className="p-3 rounded-xl flex flex-col gap-1.5 text-xs"
            style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5 text-amber-400" />
                Atmospheric Model Forecast
              </span>
              <span
                className="text-[9px] font-bold px-2 py-0.5 rounded-full border"
                style={{
                  color: forecastData?.status === 'active' ? '#10B981' : forecastData?.status === 'stale' ? '#F59E0B' : '#94A3B8',
                  background: forecastData?.status === 'active' ? 'rgba(16,185,129,0.1)' : forecastData?.status === 'stale' ? 'rgba(245,158,11,0.1)' : 'rgba(148,163,184,0.1)',
                  borderColor: forecastData?.status === 'active' ? 'rgba(16,185,129,0.3)' : forecastData?.status === 'stale' ? 'rgba(245,158,11,0.3)' : 'rgba(148,163,184,0.25)',
                }}
              >
                {forecastData?.status === 'active' ? 'Active 120h Cycle' : forecastData?.status === 'stale' ? 'Stale Cycle (>24h)' : 'Awaiting Publication'}
              </span>
            </div>
            <p className="text-[10px] font-medium text-sky-300">
              Review 72-hour CPCB NAQI model forecast projections for the selected station.
            </p>
            <p className="text-[10px] text-slate-400">
              {forecastData?.status === 'active'
                ? `Validated ECMWF-IFS-CAMS cycle anchored at ${forecastData.cycleAnchorAt ? new Date(forecastData.cycleAnchorAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }) : ''} IST.`
                : forecastData?.status === 'stale'
                ? 'Published forecast cycle is older than 24 hours. Awaiting next operator publication cycle.'
                : 'No model forecast cycle is currently published for this station.'}
            </p>
            <p className="text-[9px] text-amber-400/80 italic border-t border-white/5 pt-1">
              Notice: Model-derived forecast indicator. Not official regulatory CPCB monitoring AQI.
            </p>
          </div>

          {/* Station Coordinates & Source Attribution */}
          <div
            className="pt-2 border-t flex flex-col gap-1.5 text-[10px]"
            style={{ borderColor: 'var(--bw-border)', color: 'var(--bw-text-subtle)' }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                Coordinates: {station.coordinates.latitude.toFixed(4)}°N, {station.coordinates.longitude.toFixed(4)}°E
              </span>
              <a
                href={`https://openaq.org/locations/${station.openAqId}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 hover:underline cursor-pointer font-semibold"
                style={{ color: 'var(--bw-primary)' }}
              >
                <span>OpenAQ Location #{station.openAqId}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <p className="text-[9px] text-slate-500">
              Source Attribution: {observation.sourceAttribution || `OpenAQ v3 / ${station.provider}`}
            </p>
          </div>
        </>
      ) : (
        <div
          className="p-6 rounded-xl flex flex-col items-center text-center text-xs gap-1.5"
          style={{ background: 'var(--bw-surface-2)', color: 'var(--bw-text-muted)' }}
        >
          <Info className="h-5 w-5 opacity-60" />
          <span>No live observation recorded in the past 24 hours.</span>
          <span className="text-[10px] text-slate-500">
            Station may be currently undergoing sensor maintenance or calibration.
          </span>
        </div>
      )}
    </div>
  )
}
