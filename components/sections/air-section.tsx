'use client'

import { useState, useEffect, useMemo, useCallback } from 'react'
import dynamic from 'next/dynamic'
import {
  MapPin,
  Radio,
  Search,
  Activity,
  Calendar,
  Layers,
  Info,
  Clock,
  ShieldAlert,
  CheckCircle2,
  Wind,
  Globe2,
  SlidersHorizontal,
  ChevronUp,
  X,
} from 'lucide-react'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { AqiGauge } from '@/components/aqi/aqi-gauge'
import { DataSourceBadge } from '@/components/aqi/data-source-badge'
import { AqiTrendChart, HistoricalTrendResponse } from '@/components/charts/aqi-trend-chart'
import { minutesAgo } from '@/lib/utils'
import { StationData, StationObservation, StationPanel } from '@/components/map/station-panel'
import {
  StationFilters,
  DEFAULT_STATION_FILTERS,
  filterStations,
  isStationInRegion,
} from '@/lib/air-providers/station-filters'
import { MapPresetKey } from '@/lib/air-providers/india-stations'

// Client-side only dynamic import for MapLibre GL JS to prevent SSR issues
const AqiMap = dynamic(() => import('@/components/map/aqi-map').then((m) => m.AqiMap), {
  ssr: false,
  loading: () => (
    <div
      className="w-full min-h-[520px] rounded-2xl flex flex-col items-center justify-center gap-3 border"
      style={{
        background: 'var(--bw-surface-1)',
        borderColor: 'var(--bw-border)',
      }}
    >
      <div
        className="w-7 h-7 border-2 border-t-transparent rounded-full animate-spin"
        style={{ borderColor: 'var(--bw-primary)', borderTopColor: 'transparent' }}
      />
      <span className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
        Loading Delhi NCR Air Intelligence Map...
      </span>
    </div>
  ),
})

export function AirSection({ isStandalone = false }: { isStandalone?: boolean }) {
  const [stations, setStations] = useState<StationData[]>([])
  const [stationMeta, setStationMeta] = useState<{
    total: number
    activeCount: number
    staleCount: number
    neverReportedCount: number
  } | null>(null)
  const [selectedStationId, setSelectedStationId] = useState<number | null>(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('stationId')
      if (p) {
        const idNum = parseInt(p, 10)
        if (!isNaN(idNum)) return idNum
      }
      const saved = localStorage.getItem('bw_selected_station_id')
      if (saved) {
        const parsed = parseInt(saved, 10)
        if (!isNaN(parsed)) return parsed
      }
      const savedCity = localStorage.getItem('bw_user_primary_city')
      if (savedCity) {
        const cLower = savedCity.toLowerCase()
        if (cLower.includes('greater noida')) return 8182
        if (cLower.includes('gurugram') || cLower.includes('gurgaon')) return 6978
        if (cLower.includes('faridabad')) return 234
        if (cLower.includes('ghaziabad')) return 236
      }
      const cachedCoords = localStorage.getItem('bw_user_coords')
      if (cachedCoords) {
        try {
          const { lat, lng } = JSON.parse(cachedCoords)
          if (lat >= 28.38 && lat <= 28.58 && lng >= 77.40 && lng <= 77.62) {
            return 8182
          }
        } catch {}
      }
    }
    return 8182 // Instant Knowledge Park III default
  })
  const [hoveredStation, setHoveredStation] = useState<StationData | null>(null)
  const [selectedRegion, setSelectedRegion] = useState<MapPresetKey>('all-ncr')
  const [searchQuery, setSearchQuery] = useState('')
  const [filters, setFilters] = useState<StationFilters>(DEFAULT_STATION_FILTERS)
  const [liveAqiMap, setLiveAqiMap] = useState<Record<number, number>>({})

  // Station Observation & Historical Trend State
  const [stationObservation, setStationObservation] = useState<StationObservation | null>(null)
  const [trendData, setTrendData] = useState<HistoricalTrendResponse | null>(null)
  const [trendRange, setTrendRange] = useState<'24h' | '7d' | '14d'>('14d')
  const [trendPollutant, setTrendPollutant] = useState<string>('pm25')

  const [loading, setLoading] = useState(true)
  const [obsLoading, setObsLoading] = useState(false)
  const [trendLoading, setTrendLoading] = useState(false)

  // Mobile Bottom Sheet Drawer State
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false)

  // Deep linking to target station via URL query param e.g. /air?stationId=2187
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const p = new URLSearchParams(window.location.search).get('stationId')
      if (p) {
        const idNum = parseInt(p, 10)
        if (!isNaN(idNum)) {
          setSelectedStationId(idNum)
        }
      }
    }
  }, [])

  // 1. Fetch stations across Delhi NCR (6 regions) from /api/aqi/stations?scope=delhi-ncr
  useEffect(() => {
    fetch('/api/aqi/stations?scope=delhi-ncr')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.stations && Array.isArray(data.stations)) {
          setStations(data.stations)
          const activeList = data.stations.filter((s: any) => s.isActive)
          setStationMeta({
            total: data.total || data.stations.length,
            activeCount: data.activeCount || activeList.length,
            staleCount: data.staleCount || 0,
            neverReportedCount: data.neverReportedCount || 0,
          })

          // Auto-select station based on user's saved city or location preference
          let matchedStationId: number | null = null
          if (typeof window !== 'undefined') {
            const savedCity = localStorage.getItem('bw_user_primary_city')
            if (savedCity) {
              const match = data.stations.find(
                (s: any) => (s.city && s.city.toLowerCase().includes(savedCity.toLowerCase())) || s.name.toLowerCase().includes(savedCity.toLowerCase())
              )
              if (match) {
                matchedStationId = match.openAqId
              }
            }
          }

          if (matchedStationId) {
            setSelectedStationId(matchedStationId)
          }
        }
      })
      .catch((err) => console.warn('Failed to load stations', err))
      .finally(() => setLoading(false))
  }, [])

  // Geolocation-based nearest station detection on map
  useEffect(() => {
    if (typeof window === 'undefined' || !navigator.geolocation) return
    const savedCity = localStorage.getItem('bw_user_primary_city')
    if (savedCity) return // Respect explicit profile city

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const uLat = pos.coords.latitude
        const uLng = pos.coords.longitude
        try {
          localStorage.setItem('bw_user_coords', JSON.stringify({ lat: uLat, lng: uLng }))
        } catch {}

        if (stations.length === 0) return
        let closest = stations[0]
        let minDist = Infinity
        for (const s of stations) {
          const sLat = s.coordinates?.latitude || 28.6
          const sLng = s.coordinates?.longitude || 77.2
          const d = Math.hypot(uLat - sLat, uLng - sLng)
          if (d < minDist) {
            minDist = d
            closest = s
          }
        }
        if (closest && closest.openAqId !== selectedStationId) {
          setSelectedStationId(closest.openAqId)
          try {
            localStorage.setItem('bw_selected_station_id', String(closest.openAqId))
          } catch {}
        }
      },
      () => {},
      { timeout: 7000 }
    )
  }, [stations])

  const selectedStation = stations.find((s) => s.openAqId === selectedStationId) || (stations.length > 0 ? stations[0] : null)

  // 2. Fetch selected station live observation (strictly controlled by selectedStationId)
  useEffect(() => {
    if (!selectedStation?.openAqId) return

    setObsLoading(true)
    fetch(`/api/aqi/live?stationId=${selectedStation.openAqId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((obs) => {
        if (obs) {
          setStationObservation(obs)
          // Cache live AQI into map for category filtering and marker coloring
          if (obs.cpcbAqi?.aqi) {
            setLiveAqiMap((prev) => ({
              ...prev,
              [selectedStation.openAqId]: obs.cpcbAqi.aqi,
            }))
          }
        }
      })
      .catch((err) => console.warn('Failed to load live station observation', err))
      .finally(() => setObsLoading(false))
  }, [selectedStation?.openAqId])

  // 3. Fetch historical trend for selected station, range, and pollutant
  useEffect(() => {
    if (!selectedStationId) return

    setTrendLoading(true)
    fetch(
      `/api/aqi/trend?stationId=${selectedStationId}&range=${trendRange}&pollutant=${trendPollutant}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((trend) => {
        if (trend) {
          setTrendData(trend)
        }
      })
      .catch((err) => console.warn('Failed to load historical trend', err))
      .finally(() => setTrendLoading(false))
  }, [selectedStationId, trendRange, trendPollutant])

  // Synchronized filtered stations list for both map and directory
  const filteredStations = useMemo(() => {
    return filterStations(stations, filters, searchQuery, liveAqiMap)
  }, [stations, filters, searchQuery, liveAqiMap])

  const activeCount = stations.filter((s) => s.isActive).length

  const handlePresetChange = (preset: MapPresetKey) => {
    setSelectedRegion(preset)
    setFilters((prev) => ({ ...prev, region: preset }))

    // If current selected station is outside the new region, select a valid station in that region
    if (preset !== 'all-ncr') {
      const regionStations = stations.filter((st) => isStationInRegion(st, preset))
      const isCurrentInRegion = regionStations.some((st) => st.openAqId === selectedStationId)
      if (!isCurrentInRegion) {
        const activeInRegion = regionStations.find((st) => st.isActive) || regionStations[0]
        if (activeInRegion) {
          setSelectedStationId(activeInRegion.openAqId)
          if (typeof window !== 'undefined') {
            localStorage.setItem('bw_selected_station_id', String(activeInRegion.openAqId))
          }
        }
      }
    }
  }

  const handleStationSelect = (st: StationData) => {
    setSelectedStationId(st.openAqId)
    setHoveredStation(null) // Lock the selection
    if (typeof window !== 'undefined') {
      localStorage.setItem('bw_selected_station_id', String(st.openAqId))
    }
    // If the selected station is outside the active region filter, reset region to all-ncr
    if (selectedRegion !== 'all-ncr' && !isStationInRegion(st, selectedRegion)) {
      setSelectedRegion('all-ncr')
      setFilters((prev) => ({ ...prev, region: 'all-ncr' }))
    }
    // On mobile, automatically open the drawer when a station is clicked
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileDrawerOpen(true)
    }
  }

  const handleViewportChange = useCallback((_visible: StationData[]) => {
    // Strictly preserve canonical selectedStationId during panning/zooming.
    // Map viewports inform bounds without overwriting the user's selected station.
  }, [])

  return (
    <div className="flex flex-col gap-6">
      {/* Header & Stats Bar */}
      <div
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b"
        style={{ borderColor: 'var(--bw-border)' }}
      >
        <div className="flex items-center gap-2">
          {!isStandalone && (
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg"
              style={{ background: 'var(--bw-primary-muted)', color: 'var(--bw-primary)' }}
            >
              <Wind className="h-4 w-4" />
            </span>
          )}
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--bw-text)' }}>
              Delhi NCR Air Quality Intelligence &amp; Interactive Map
            </h2>
            <p className="text-xs font-semibold text-sky-400 mt-1">
              Choose a region or select a station marker to explore local readings.
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--bw-text-muted)' }}>
              Continuous statutory CAAQMS monitoring network across Delhi NCR (New Delhi, Faridabad, Ghaziabad, Noida, Gurugram, Greater Noida) with real-time CPCB NAQI calculation and sensor deduplication.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold"
            style={{
              background: 'var(--bw-surface-2)',
              border: '1px solid var(--bw-border)',
              color: 'var(--bw-text)',
            }}
          >
            <Radio className="h-3.5 w-3.5" style={{ color: 'var(--bw-primary)' }} />
            <span>{activeCount} Active Stations</span>
          </div>
          <div
            className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-semibold"
            style={{
              background: 'var(--bw-surface-2)',
              border: '1px solid var(--bw-border)',
              color: 'var(--bw-text)',
            }}
          >
            <Clock className="h-3.5 w-3.5" style={{ color: '#F59E0B' }} />
            <span>Live Sync</span>
          </div>
        </div>
      </div>

      {/* TOP SECTION: Interactive Air Map + Station Details Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Interactive Map (8 cols on lg) */}
        <div className="lg:col-span-8 flex flex-col gap-2">
          <AqiMap
            stations={stations}
            filteredStations={filteredStations}
            filters={filters}
            onFiltersChange={setFilters}
            activePreset={selectedRegion}
            onPresetChange={handlePresetChange}
            selectedStationId={selectedStationId}
            onSelectStation={handleStationSelect}
            onHoverStation={setHoveredStation}
            onViewportChange={handleViewportChange}
            liveAqiMap={liveAqiMap}
            className="min-h-[540px] shadow-xl"
          />
        </div>

        {/* Selected Station Live Panel (4 cols on lg, hidden on mobile in favor of bottom drawer) */}
        <div className="hidden lg:flex lg:col-span-4 flex-col gap-4">
          <StationPanel
            station={selectedStation}
            observation={stationObservation}
            loading={obsLoading}
          />
        </div>
      </div>

      {/* Mobile Station Details Floating Button */}
      {selectedStation && (
        <div className="lg:hidden fixed bottom-5 right-5 z-40">
          <button
            onClick={() => setMobileDrawerOpen(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-2xl shadow-2xl text-xs font-bold text-white transition-all transform hover:scale-105 active:scale-95 cursor-pointer backdrop-blur-lg"
            style={{
              background: 'linear-gradient(135deg, #1558C9, #0D9488)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              boxShadow: '0 8px 30px rgba(21, 88, 201, 0.5)',
            }}
          >
            <ChevronUp className="h-4 w-4" />
            <span>View {selectedStation?.name.split(',')[0] || 'Station'} Details</span>
          </button>
        </div>
      )}

      {/* Mobile Station Details Bottom Sheet Drawer Modal */}
      {mobileDrawerOpen && selectedStation && (
        <div className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end bg-black/70 backdrop-blur-sm animate-in fade-in">
          <div
            className="w-full rounded-t-3xl border-t shadow-2xl relative"
            style={{
              background: 'var(--bw-surface-1)',
              borderColor: 'var(--bw-border)',
            }}
          >
            <StationPanel
              station={selectedStation}
              observation={stationObservation}
              loading={obsLoading}
              onClose={() => setMobileDrawerOpen(false)}
              isMobileDrawer={true}
            />
          </div>
        </div>
      )}

      {/* BOTTOM SECTION: Station Browser (5 cols) & Historical Trend / Methodology (7 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Station Directory Browser */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <Card className="flex flex-col gap-3">
            <CardHeader className="flex flex-col gap-2 items-stretch mb-1">
              <div className="flex items-center justify-between w-full">
                <div className="flex items-center gap-2">
                  <Radio className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                  <CardTitle className="mb-0 text-xs uppercase tracking-wider font-bold">Delhi NCR Stations</CardTitle>
                </div>
                {stationMeta && (
                  <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-slate-800/90 border border-slate-700/60 flex items-center gap-1.5">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <strong className="text-emerald-400 font-semibold">{activeCount} active</strong>
                    <span className="text-slate-500">/</span>
                    <span className="text-slate-400">
                      {stations.length < stationMeta.total ? `${stations.length} of ${stationMeta.total} loaded` : `${stations.length} total`}
                    </span>
                  </span>
                )}
              </div>
              <p className="text-[11px] font-medium text-sky-300 leading-snug">
                Search by station name or region, then select a station to view its readings.
              </p>
            </CardHeader>

            {/* Search Input */}
            <div className="relative">
              <Search
                className="absolute left-3 top-2.5 h-3.5 w-3.5"
                style={{ color: 'var(--bw-text-subtle)' }}
              />
              <input
                type="text"
                placeholder="Search station or region (Noida, Gurugram, Faridabad, Anand Vihar...)"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 rounded-xl text-xs outline-none"
                style={{
                  background: 'var(--bw-surface-2)',
                  border: '1px solid var(--bw-border)',
                  color: 'var(--bw-text)',
                }}
              />
            </div>

            {/* Station List */}
            <div className="max-h-[500px] overflow-y-auto flex flex-col gap-2 pr-1">
              {filteredStations.length === 0 ? (
                <div
                  className="py-12 flex flex-col items-center justify-center text-center p-4 rounded-xl"
                  style={{ background: 'var(--bw-surface-2)', border: '1px dashed var(--bw-border)' }}
                >
                  <Info className="h-6 w-6 text-slate-500 mb-2" />
                  <p className="text-xs font-semibold text-slate-300">No matching stations found.</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Try adjusting your filters or search terms.
                  </p>
                </div>
              ) : (
                filteredStations.map((st) => {
                  const isSelected = selectedStationId === st.openAqId
                  // Freshness classification (< 24h active, >= 24h stale, never_reported, unavailable)
                  const freshness = st.freshness || (st.isActive ? 'active' : 'stale')
                  let badge = {
                    label: 'Active (< 24h)',
                    bg: 'rgba(16,185,129,0.12)',
                    color: '#10B981',
                    border: 'rgba(16,185,129,0.25)',
                  }
                  if (freshness === 'stale') {
                    badge = {
                      label: 'Stale (≥ 24h)',
                      bg: 'rgba(245,158,11,0.12)',
                      color: '#F59E0B',
                      border: 'rgba(245,158,11,0.25)',
                    }
                  } else if (freshness === 'never_reported') {
                    badge = {
                      label: 'No Observations',
                      bg: 'rgba(148,163,184,0.12)',
                      color: '#94A3B8',
                      border: 'rgba(148,163,184,0.25)',
                    }
                  } else if (freshness === 'unavailable') {
                    badge = {
                      label: 'Provider Offline',
                      bg: 'rgba(239,68,68,0.12)',
                      color: '#EF4444',
                      border: 'rgba(239,68,68,0.25)',
                    }
                  }
                  const hasSensors = st.availableSensors && st.availableSensors.length > 0

                  return (
                    <button
                      key={st.id}
                      onClick={() => handleStationSelect(st)}
                      className="p-3 rounded-xl text-left transition-all cursor-pointer flex flex-col gap-1.5"
                      style={{
                        background: isSelected ? 'var(--bw-surface-2)' : 'var(--bw-surface-1)',
                        border: isSelected
                          ? '1px solid var(--bw-primary)'
                          : '1px solid var(--bw-border)',
                        boxShadow: isSelected ? '0 0 16px var(--bw-glow)' : 'none',
                      }}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold truncate max-w-[210px]" style={{ color: 'var(--bw-text)' }}>
                          {st.name}
                        </span>
                        <span
                          className="text-[9px] font-semibold px-2 py-0.5 rounded-full border"
                          style={{
                            background: badge.bg,
                            color: badge.color,
                            borderColor: badge.border,
                          }}
                        >
                          {badge.label}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                        <span>ID: {st.openAqId} · {st.provider?.split('/')[0]}</span>
                        <span>
                          {st.lastReportedUtc ? minutesAgo(st.lastReportedUtc) : 'No recent observations'}
                        </span>
                      </div>

                      {/* Sensor parameter chips */}
                      <div className="flex flex-wrap gap-1 mt-0.5">
                        {hasSensors ? (
                          <>
                            {st.availableSensors.slice(0, 5).map((p) => (
                              <span
                                key={p}
                                className="text-[9px] uppercase font-mono px-1.5 py-0.5 rounded"
                                style={{
                                  background: 'var(--bw-surface-3)',
                                  color: 'var(--bw-text-muted)',
                                }}
                              >
                                {p}
                              </span>
                            ))}
                            {st.availableSensors.length > 5 && (
                              <span className="text-[9px]" style={{ color: 'var(--bw-text-subtle)' }}>
                                +{st.availableSensors.length - 5}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="text-[10px] text-amber-400/90 italic">
                            No active sensors registered
                          </span>
                        )}
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          </Card>
        </div>

        {/* Historical Trend Chart & Methodology (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          {/* Multi-Day Historical Trend */}
          <Card className="min-h-[300px]">
            <CardHeader>
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                <CardTitle>Historical Trend — {trendRange === '24h' ? 'Last 24 Hours' : trendRange === '14d' ? 'Last 14 Days' : 'Last 7 Days'}</CardTitle>
              </div>
              <p className="text-xs font-medium text-sky-300 mt-0.5">
                Select a pollutant and time range to compare recent measurements.
              </p>
              <span className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>
                {selectedStation?.name || 'Selected Station'}
              </span>
            </CardHeader>
            <div className="h-[280px] w-full flex flex-col">
              <AqiTrendChart
                data={trendData}
                stationName={selectedStation?.name}
                range={trendRange}
                onRangeChange={setTrendRange}
                pollutant={trendPollutant}
                onPollutantChange={setTrendPollutant}
                availablePollutants={selectedStation?.availableSensors}
                loading={trendLoading}
              />
            </div>
          </Card>

          {/* CPCB NAQI Methodology Section */}
          <Card className="flex flex-col gap-3">
            <CardHeader className="mb-0">
              <div className="flex items-center gap-2">
                <Layers className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                <CardTitle>CPCB NAQI Methodology &amp; Standards</CardTitle>
              </div>
            </CardHeader>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--bw-text-muted)' }}>
              The National Air Quality Index (NAQI) was developed by the Central Pollution Control Board (CPCB) alongside IIT Kanpur. It transforms complex concentrations of criteria pollutants into a single index using linear sub-index interpolation.
            </p>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center mt-1">
              {[
                { cat: 'Good', range: '0–50', color: '#10B981' },
                { cat: 'Satisfactory', range: '51–100', color: '#84CC16' },
                { cat: 'Moderate', range: '101–200', color: '#F59E0B' },
                { cat: 'Poor', range: '201–300', color: '#F97316' },
                { cat: 'Very Poor', range: '301–400', color: '#EF4444' },
                { cat: 'Severe', range: '401–500', color: '#991B1B' },
              ].map((tier) => (
                <div
                  key={tier.cat}
                  className="p-2 rounded-xl flex flex-col"
                  style={{
                    background: `${tier.color}15`,
                    border: `1px solid ${tier.color}35`,
                  }}
                >
                  <span className="text-[11px] font-bold" style={{ color: tier.color }}>
                    {tier.cat}
                  </span>
                  <span className="text-[10px] mt-0.5" style={{ color: 'var(--bw-text-muted)' }}>
                    {tier.range}
                  </span>
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  )
}
