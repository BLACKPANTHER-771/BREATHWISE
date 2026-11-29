'use client'

import { useState } from 'react'
import { MapPin, ArrowUpRight, Search, ChevronDown, Check } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { AqiGauge } from '@/components/aqi/aqi-gauge'
import { PollutantChip } from '@/components/aqi/pollutant-chip'
import { DataSourceBadge } from '@/components/aqi/data-source-badge'
import type { AqiReading } from '@/lib/types'
import { minutesAgo } from '@/lib/utils'

interface StationOption {
  id: number
  name: string
  locality?: string
  city?: string
  state?: string
}

interface AqiOverviewCardProps {
  reading: AqiReading
  stations?: StationOption[]
  selectedStationId?: number
  onSelectStation?: (id: number) => void
  onDetectLocation?: () => void
  isLocating?: boolean
  isLive?: boolean
}

export function AqiOverviewCard({
  reading,
  stations = [],
  selectedStationId,
  onSelectStation,
  onDetectLocation,
  isLocating = false,
  isLive = false,
}: AqiOverviewCardProps) {
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [filterQuery, setFilterQuery] = useState('')

  const query = filterQuery.toLowerCase().trim()
  const filteredStations = stations.filter((s) => {
    if (!query) return true
    return (
      s.name.toLowerCase().includes(query) ||
      (s.locality && s.locality.toLowerCase().includes(query)) ||
      (s.city && s.city.toLowerCase().includes(query)) ||
      (s.state && s.state.toLowerCase().includes(query))
    )
  })

  return (
    <Card className="flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between relative">
        <div className="relative">
          <button
            type="button"
            onClick={() => setDropdownOpen((o) => !o)}
            className="flex items-center gap-1.5 text-xs font-semibold py-1 px-2 rounded-lg cursor-pointer transition-colors"
            style={{
              background: 'var(--bw-surface-2)',
              border: '1px solid var(--bw-border)',
              color: 'var(--bw-text)',
            }}
          >
            <MapPin className="h-3.5 w-3.5" style={{ color: 'var(--bw-primary)' }} />
            <span className="truncate max-w-[140px] md:max-w-[180px]">
              {reading.stationName.split(',')[0]}
            </span>
            <ChevronDown className="h-3 w-3" style={{ color: 'var(--bw-text-subtle)' }} />
          </button>

          {/* Station Selection Dropdown */}
          {dropdownOpen && (
            <div
              className="absolute left-0 mt-1.5 w-72 rounded-2xl p-2 z-50 shadow-2xl"
              style={{
                background: 'var(--bw-surface-1)',
                border: '1px solid var(--bw-border)',
                boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
              }}
            >
              <div className="relative mb-2">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5" style={{ color: 'var(--bw-text-subtle)' }} />
                <input
                  type="text"
                  placeholder="Search Delhi NCR stations (Noida, Gurugram, Faridabad...)"
                  value={filterQuery}
                  onChange={(e) => setFilterQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 rounded-xl text-xs outline-none"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                    color: 'var(--bw-text)',
                  }}
                />
              </div>

              {/* Geolocation Quick Trigger */}
              {onDetectLocation && (
                <button
                  type="button"
                  onClick={() => {
                    onDetectLocation()
                    setDropdownOpen(false)
                  }}
                  disabled={isLocating}
                  className="w-full mb-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between transition-colors cursor-pointer text-left"
                  style={{
                    background: 'rgba(21, 88, 201, 0.15)',
                    border: '1px solid rgba(21, 88, 201, 0.4)',
                    color: 'var(--bw-primary)',
                  }}
                >
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5" />
                    <span>{isLocating ? 'Detecting your location...' : 'Use My Current Location'}</span>
                  </div>
                  <span className="text-[10px] font-mono opacity-80">Auto</span>
                </button>
              )}

              <div className="max-h-56 overflow-y-auto flex flex-col gap-1">
                {filteredStations.length === 0 ? (
                  <div className="p-3 text-center text-xs text-slate-400">
                    No station found matching &ldquo;{filterQuery}&rdquo;.
                  </div>
                ) : (
                  filteredStations.map((st) => {
                    const isSelected = selectedStationId === st.id
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          onSelectStation?.(st.id)
                          setFilterQuery('')
                          setDropdownOpen(false)
                        }}
                        className="flex items-center justify-between p-2 rounded-xl text-left text-xs transition-colors cursor-pointer"
                        style={{
                          background: isSelected ? 'var(--bw-primary-muted)' : 'transparent',
                          color: isSelected ? 'var(--bw-primary)' : 'var(--bw-text)',
                        }}
                      >
                        <div className="flex flex-col truncate mr-2">
                          <span className="truncate font-medium">{st.name}</span>
                          {st.city && (
                            <span className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                              {st.city}
                            </span>
                          )}
                        </div>
                        {isSelected && <Check className="h-3.5 w-3.5 shrink-0" />}
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <DataSourceBadge
          label={reading.dataLabel}
          source={reading.source}
          fetchedAt={minutesAgo(reading.fetchedAt)}
        />
      </div>

      {/* Gauge + Pollutants */}
      <div className="flex items-center gap-6">
        <AqiGauge
          aqi={reading.aqi}
          category={reading.category}
          size={160}
          strokeWidth={11}
        />
        <div className="flex flex-col gap-3 flex-1">
          {reading.pollutants && reading.pollutants.length > 0 ? (
            reading.pollutants.slice(0, 3).map((p) => (
              <div key={p.name} className="flex items-center justify-between gap-3">
                <PollutantChip pollutant={p} />
                <div
                  className="h-1.5 flex-1 rounded-full overflow-hidden"
                  style={{ background: 'var(--bw-surface-3)' }}
                >
                  <div
                    className="h-full rounded-full transition-all duration-700"
                    style={{
                      width: `${Math.min((p.value / 250) * 100, 100)}%`,
                      background: 'var(--bw-primary)',
                    }}
                  />
                </div>
              </div>
            ))
          ) : (
            <p className="text-xs text-slate-400 italic">No discrete criteria pollutant sensors active.</p>
          )}
        </div>
      </div>

      {/* Footer & Attribution */}
      <div
        className="flex items-center justify-between pt-1"
        style={{ borderTop: '1px solid var(--bw-border)' }}
      >
        <div className="flex items-center gap-1 text-xs font-medium" style={{ color: '#F97316' }}>
          <ArrowUpRight className="h-3.5 w-3.5" />
          <span>{isLive ? 'Verified Indian CPCB AQI' : 'Sample Mode'}</span>
        </div>
        <p className="text-[10px] truncate max-w-[200px]" style={{ color: 'var(--bw-text-subtle)' }}>
          {reading.stationName}
        </p>
      </div>
    </Card>
  )
}
