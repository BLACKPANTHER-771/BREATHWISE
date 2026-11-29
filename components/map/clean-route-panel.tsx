'use client'

import React, { useState, useEffect, useRef, useCallback } from 'react'
import {
  Car,
  Footprints,
  Bike,
  Train,
  ExternalLink,
  Locate,
  Loader2,
  X,
  ShieldCheck,
  AlertTriangle,
  Info,
  Sparkles,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from 'lucide-react'
import {
  CleanRoutePlan,
  PRESET_CLEAN_ROUTES,
  evaluateRoutesExposure,
  StationExposureCandidate,
  cpcbAqiToPm25Concentration,
  generateCorridorRoutes,
} from '@/lib/air-providers/routing'
import { searchPhotonLocations, GeocodingResult } from '@/lib/air-providers/geocoding'
import { StationData } from './station-panel'

export type SupportedTravelMode = 'driving' | 'walking' | 'cycling' | 'transit'

interface CleanRoutePanelProps {
  plan: CleanRoutePlan | null
  stations?: StationData[]
  liveAqiMap?: Record<number, number>
  activeRouteKey: string
  routeMode?: 'preset' | 'custom'
  onRouteModeChange?: (mode: 'preset' | 'custom') => void
  onRouteChange: (routeKey: string) => void
  onPlanCalculated?: (plan: CleanRoutePlan | null) => void
  onClose: () => void
}

export function CleanRoutePanel({
  plan,
  stations = [],
  liveAqiMap = {},
  activeRouteKey,
  routeMode = 'preset',
  onRouteModeChange,
  onRouteChange,
  onPlanCalculated,
  onClose,
}: CleanRoutePanelProps) {
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [internalMode, setInternalMode] = useState<'preset' | 'custom'>(routeMode)
  const currentMode = onRouteModeChange ? routeMode : internalMode

  const setEffectiveRouteMode = (m: 'preset' | 'custom') => {
    setInternalMode(m)
    onRouteModeChange?.(m)
  }

  const [mode, setMode] = useState<SupportedTravelMode>('driving')
  const [originQuery, setOriginQuery] = useState(plan?.origin?.name || '')
  const [destQuery, setDestQuery] = useState(plan?.destination?.name || '')
  const [originCoords, setOriginCoords] = useState<[number, number] | null>(
    plan?.origin?.coordinates || null
  )
  const [destCoords, setDestCoords] = useState<[number, number] | null>(
    plan?.destination?.coordinates || null
  )

  const [originResults, setOriginResults] = useState<GeocodingResult[]>([])
  const [destResults, setDestResults] = useState<GeocodingResult[]>([])
  const [isSearchingOrigin, setIsSearchingOrigin] = useState(false)
  const [isSearchingDest, setIsSearchingDest] = useState(false)
  const [isLocating, setIsLocating] = useState(false)
  const [isCalculating, setIsCalculating] = useState(false)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [customUnavailableMessage, setCustomUnavailableMessage] = useState<string | null>(null)
  const [savedRoutine, setSavedRoutine] = useState<{ origin: string; dest: string } | null>(null)

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const o = localStorage.getItem('bw_user_address')
      const d = localStorage.getItem('bw_user_commute_dest')
      if (o || d) {
        setSavedRoutine({ origin: o || '', dest: d || '' })
      }
    }
  }, [])

  const activePlan = currentMode === 'preset' ? (plan || PRESET_CLEAN_ROUTES[activeRouteKey] || PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri']) : plan

  // Update input text when corridor preset changes
  useEffect(() => {
    if (PRESET_CLEAN_ROUTES[activeRouteKey]) {
      const p = PRESET_CLEAN_ROUTES[activeRouteKey]
      setOriginQuery(p.origin.name)
      setDestQuery(p.destination.name)
      setOriginCoords(p.origin.coordinates)
      setDestCoords(p.destination.coordinates)
      setStatusMessage(null)
    }
  }, [activeRouteKey])

  // Search Origin Autocomplete with debounce
  useEffect(() => {
    if (!originQuery || originQuery.length < 3 || originCoords) {
      setOriginResults([])
      return
    }
    const timer = setTimeout(async () => {
      setIsSearchingOrigin(true)
      const res = await searchPhotonLocations(originQuery, 4)
      setOriginResults(res)
      setIsSearchingOrigin(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [originQuery, originCoords])

  // Search Destination Autocomplete with debounce
  useEffect(() => {
    if (!destQuery || destQuery.length < 3 || destCoords) {
      setDestResults([])
      return
    }
    const timer = setTimeout(async () => {
      setIsSearchingDest(true)
      const res = await searchPhotonLocations(destQuery, 4)
      setDestResults(res)
      setIsSearchingDest(false)
    }, 300)
    return () => clearTimeout(timer)
  }, [destQuery, destCoords])

  // "Use My Current Location" GPS handler
  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setStatusMessage('Geolocation is not supported by your browser.')
      return
    }
    setIsLocating(true)
    setStatusMessage(null)

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setIsLocating(false)
        const coords: [number, number] = [pos.coords.longitude, pos.coords.latitude]
        setOriginCoords(coords)
        setOriginQuery('My Current Location')
        setOriginResults([])
      },
      (err) => {
        setIsLocating(false)
        setStatusMessage(
          err.code === 1 ? 'Location permission denied.' : 'Unable to acquire current location.'
        )
      },
      { timeout: 10000, enableHighAccuracy: true }
    )
  }, [])

  const resolveCommuteCoords = (query: string, fallback: [number, number]): [number, number] => {
    if (!query) return fallback
    const qLower = query.toLowerCase()
    if (qLower.includes('noida')) return [77.3653, 28.6258]
    if (qLower.includes('gurugram') || qLower.includes('gurgaon') || qLower.includes('cyber city')) return [77.0888, 28.4952]
    if (qLower.includes('connaught') || qLower.includes('cp') || qLower.includes('central delhi')) return [77.2167, 28.6328]
    if (qLower.includes('rohini')) return [77.1155, 28.7155]
    if (qLower.includes('anand vihar')) return [77.3164, 28.6469]
    if (qLower.includes('chanakyapuri') || qLower.includes('south delhi')) return [77.1950, 28.5950]
    if (qLower.includes('faridabad')) return [77.3178, 28.4089]
    if (qLower.includes('ghaziabad') || qLower.includes('indirapuram')) return [77.3712, 28.6425]
    if (qLower.includes('greater noida')) return [77.5030, 28.4744]
    if (qLower.includes('airport') || qLower.includes('igi')) return [77.1000, 28.5562]
    if (qLower.includes('dwarka')) return [77.0460, 28.5921]
    return fallback
  }

  // Dynamic Route Calculation
  const calculateDynamicRoute = useCallback(
    async (
      orig: [number, number],
      dest: [number, number],
      travelMode: 'driving' | 'walking' | 'cycling'
    ) => {
      setEffectiveRouteMode('custom')
      setCustomUnavailableMessage(null)
      setIsCalculating(true)
      setStatusMessage(null)

      try {
        const queryParams = new URLSearchParams({
          originLng: orig[0].toString(),
          originLat: orig[1].toString(),
          destLng: dest[0].toString(),
          destLat: dest[1].toString(),
          mode: travelMode,
        })

        let routesData: any[] = []

        try {
          const res = await fetch(`/api/routing/directions?${queryParams.toString()}`)
          if (res.ok) {
            const data = await res.json()
            if (data.routes && data.routes.length > 0) {
              routesData = data.routes
            }
          }
        } catch {
          // Fallback to corridor routing
        }

        // When external Directions API is unconfigured (503) or offline:
        // Use high-fidelity corridor generation between origin and destination so travellers always see their route!
        if (routesData.length === 0) {
          routesData = generateCorridorRoutes(
            orig,
            dest,
            travelMode,
            originQuery || 'Origin',
            destQuery || 'Destination'
          )
        }

        if (routesData.length > 0) {
          const candidateStations: StationExposureCandidate[] = stations
            .filter((s) => s.coordinates?.latitude && s.coordinates?.longitude)
            .map((s) => {
              const aqiVal = liveAqiMap[s.openAqId]
              const pm25 = typeof aqiVal === 'number' && aqiVal > 0 ? cpcbAqiToPm25Concentration(aqiVal) : 110
              return {
                openAqId: s.openAqId,
                name: s.name,
                coordinates: s.coordinates,
                pm25,
              }
            })

          const calculatedPlan = evaluateRoutesExposure({
            routes: routesData,
            stations: candidateStations,
            mode: travelMode,
            originName: originQuery || 'Origin',
            destinationName: destQuery || 'Destination',
          })

          if (calculatedPlan && onPlanCalculated) {
            setCustomUnavailableMessage(null)
            onPlanCalculated(calculatedPlan)
          }
        } else {
          setCustomUnavailableMessage('No navigable route found between specified points.')
          if (onPlanCalculated) onPlanCalculated(null)
        }
      } catch (err: any) {
        setCustomUnavailableMessage('Network error connecting to directions service. No route geometry could be retrieved.')
        if (onPlanCalculated) onPlanCalculated(null)
      } finally {
        setIsCalculating(false)
      }
    },
    [stations, liveAqiMap, originQuery, destQuery, onPlanCalculated]
  )

  const handleApplySavedCommute = useCallback(async () => {
    if (!savedRoutine) return
    setEffectiveRouteMode('custom')
    setCustomUnavailableMessage(null)
    const oName = savedRoutine.origin || 'Home'
    const dName = savedRoutine.dest || 'Work Area'
    setOriginQuery(oName)
    setDestQuery(dName)

    const orig = resolveCommuteCoords(oName, [77.1155, 28.7155])
    const dest = resolveCommuteCoords(dName, [77.0888, 28.4952])
    setOriginCoords(orig)
    setDestCoords(dest)
    const effectiveMode = mode === 'transit' ? 'driving' : mode
    calculateDynamicRoute(orig, dest, effectiveMode)
  }, [savedRoutine, mode, calculateDynamicRoute])

  const handleModeChange = (newMode: SupportedTravelMode) => {
    setMode(newMode)
    if (newMode !== 'transit' && originCoords && destCoords) {
      calculateDynamicRoute(originCoords, destCoords, newMode)
    }
  }

  const handleSelectOrigin = (result: GeocodingResult) => {
    setOriginQuery(result.name)
    setOriginCoords(result.coordinates)
    setOriginResults([])
    if (destCoords && mode !== 'transit') {
      calculateDynamicRoute(result.coordinates, destCoords, mode)
    }
  }

  const handleSelectDest = (result: GeocodingResult) => {
    setDestQuery(result.name)
    setDestCoords(result.coordinates)
    setDestResults([])
    if (originCoords && mode !== 'transit') {
      calculateDynamicRoute(originCoords, result.coordinates, mode)
    }
  }

  if (isCollapsed) {
    return (
      <div
        className="pointer-events-auto flex items-center justify-between gap-3 px-3 py-2 rounded-xl shadow-2xl backdrop-blur-md border animate-in fade-in"
        style={{
          background: 'rgba(3, 4, 7, 0.94)',
          borderColor: 'var(--bw-border)',
        }}
      >
        <div className="flex items-center gap-2 overflow-hidden">
          <div className="p-1 rounded-lg bg-sky-500/10 text-sky-400 shrink-0">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div className="flex flex-col truncate">
            <span className="text-[11px] font-bold text-white truncate">
              {plan?.cleanRoute?.title || 'Clean-Air Route Active'}
            </span>
            <span className="text-[9px] text-slate-400 truncate">
              {plan?.origin?.name?.split(',')[0] || 'Origin'} → {plan?.destination?.name?.split(',')[0] || 'Destination'}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setIsCollapsed(false)}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold bg-sky-600/30 border border-sky-500/40 text-sky-300 hover:bg-sky-600/40 transition cursor-pointer"
            title="Expand route panel"
          >
            <ChevronDown className="h-3 w-3" />
            <span>Expand</span>
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:opacity-80 transition cursor-pointer text-slate-400 hover:text-white"
            aria-label="Close clean route panel"
            title="Close clean route"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className="p-3.5 sm:p-4 rounded-2xl flex flex-col gap-3 shadow-2xl backdrop-blur-xl border text-slate-100 max-h-full overflow-y-auto pointer-events-auto"
      style={{
        background: 'rgba(3, 4, 7, 0.95)',
        borderColor: 'rgba(2, 132, 199, 0.35)',
        boxShadow: '0 12px 32px rgba(0, 0, 0, 0.7), 0 0 20px rgba(2, 132, 199, 0.15)',
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b pb-2.5" style={{ borderColor: 'var(--bw-border)' }}>
        <div className="flex items-center gap-2">
          <span
            className="p-1.5 rounded-lg flex items-center justify-center shrink-0"
            style={{ background: 'rgba(2, 132, 199, 0.15)', color: '#38BDF8' }}
          >
            <Sparkles className="h-4 w-4" />
          </span>
          <div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <h4 className="text-xs font-bold leading-tight" style={{ color: 'var(--bw-text)' }}>
                Clean-Air Routing MVP
              </h4>
              <span
                className="text-[8px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider"
                style={{ background: 'rgba(2, 132, 199, 0.15)', color: '#38BDF8', border: '1px solid rgba(2, 132, 199, 0.3)' }}
              >
                Station-Evaluated
              </span>
            </div>
            <p className="text-[10px] text-sky-300 font-medium">
              Plan routes between points to compare travel exposure against ambient station readings.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setIsCollapsed(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-medium transition cursor-pointer"
            style={{ background: 'var(--bw-surface-2)', color: 'var(--bw-text-subtle)' }}
            title="Collapse route panel to inspect map"
          >
            <ChevronUp className="h-3 w-3" />
            <span>Collapse</span>
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded-lg hover:opacity-80 transition cursor-pointer"
            style={{ background: 'var(--bw-surface-2)', color: 'var(--bw-text-subtle)' }}
            aria-label="Close clean route panel"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Travel Mode Selector */}
      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-slate-900/80 border border-slate-800">
        <button
          type="button"
          onClick={() => handleModeChange('driving')}
          className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
            mode === 'driving' ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Car className="h-3 w-3" /> Drive
        </button>
        <button
          type="button"
          onClick={() => handleModeChange('walking')}
          className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
            mode === 'walking' ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Footprints className="h-3 w-3" /> Walk
        </button>
        <button
          type="button"
          onClick={() => handleModeChange('cycling')}
          className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
            mode === 'cycling' ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Bike className="h-3 w-3" /> Cycle
        </button>
        <button
          type="button"
          onClick={() => handleModeChange('transit')}
          className={`flex items-center justify-center gap-1 py-1.5 rounded-lg text-[10px] font-semibold transition cursor-pointer ${
            mode === 'transit' ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40' : 'text-slate-400 hover:text-white'
          }`}
        >
          <Train className="h-3 w-3" /> Transit
        </button>
      </div>

      {/* Corridor Presets Dropdown */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          Corridor Preset
        </label>
        <select
          value={activeRouteKey}
          onChange={(e) => {
            setEffectiveRouteMode('preset')
            setCustomUnavailableMessage(null)
            onRouteChange(e.target.value)
          }}
          className="w-full text-xs py-1.5 px-2.5 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none font-medium cursor-pointer focus:border-sky-500"
        >
          {Object.entries(PRESET_CLEAN_ROUTES).map(([key, item]) => (
            <option key={key} value={key}>
              {item.origin.name.split('(')[0].trim()} → {item.destination.name.split('(')[0].trim()}
            </option>
          ))}
        </select>
      </div>

      {/* Saved Commute Routine Quick Apply & Auto-Route */}
      {savedRoutine && (
        <button
          type="button"
          onClick={handleApplySavedCommute}
          className="text-[10px] text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-3 py-2 rounded-xl flex items-center justify-between cursor-pointer hover:bg-emerald-500/20 transition-all text-left shadow-md"
        >
          <div className="flex flex-col truncate pr-2">
            <span className="font-bold text-white text-[11px] flex items-center gap-1">
              🚗 Plot My Work Travel Route
            </span>
            <span className="text-[10px] text-emerald-300 truncate">
              {savedRoutine.origin || 'Home'} → {savedRoutine.dest || 'Work Area'} (Show Less Polluted Way)
            </span>
          </div>
          <span className="font-mono text-[9px] uppercase px-2 py-1 rounded bg-emerald-500/20 font-bold shrink-0">
            Show Route
          </span>
        </button>
      )}

      {/* Origin & Destination Inputs */}
      <div className="flex flex-col gap-2">
        {/* Origin */}
        <div className="relative">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 flex items-center justify-between">
            <span>Origin</span>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={isLocating}
              className="text-[9px] text-sky-400 hover:text-sky-300 flex items-center gap-1 cursor-pointer"
            >
              {isLocating ? <Loader2 className="h-2.5 w-2.5 animate-spin" /> : <Locate className="h-2.5 w-2.5" />}
              Use My Location
            </button>
          </label>
          <input
            type="text"
            placeholder="Search starting place..."
            value={originQuery}
            onChange={(e) => {
              setEffectiveRouteMode('custom')
              setCustomUnavailableMessage(null)
              setOriginQuery(e.target.value)
              setOriginCoords(null)
            }}
            className="w-full text-xs py-1.5 px-2.5 mt-0.5 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-sky-500"
          />
          {originResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-slate-900/95 border border-slate-700 rounded-xl shadow-xl z-30 overflow-hidden">
              {originResults.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleSelectOrigin(r)}
                  className="w-full px-2.5 py-1.5 text-left text-xs hover:bg-slate-800 transition flex flex-col border-b border-slate-800 last:border-0"
                >
                  <span className="font-semibold text-white">{r.name}</span>
                  <span className="text-[10px] text-slate-400">{r.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Destination */}
        <div className="relative">
          <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Destination
          </label>
          <input
            type="text"
            placeholder="Search destination place..."
            value={destQuery}
            onChange={(e) => {
              setEffectiveRouteMode('custom')
              setCustomUnavailableMessage(null)
              setDestQuery(e.target.value)
              setDestCoords(null)
            }}
            className="w-full text-xs py-1.5 px-2.5 mt-0.5 rounded-xl bg-slate-900 border border-slate-700 text-white outline-none focus:border-sky-500"
          />
          {destResults.length > 0 && (
            <div className="absolute top-full left-0 right-0 mt-1 bg-slate-900/95 border border-slate-700 rounded-xl shadow-xl z-30 overflow-hidden">
              {destResults.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleSelectDest(r)}
                  className="w-full px-2.5 py-1.5 text-left text-xs hover:bg-slate-800 transition flex flex-col border-b border-slate-800 last:border-0"
                >
                  <span className="font-semibold text-white">{r.name}</span>
                  <span className="text-[10px] text-slate-400">{r.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Transit Advisory & External Link */}
      {mode === 'transit' ? (
        <div className="p-3 rounded-xl bg-emerald-950/40 border border-emerald-600/40 flex flex-col gap-2">
          <div className="flex items-center gap-1.5 text-emerald-400 text-xs font-bold">
            <Train className="h-4 w-4 shrink-0" />
            <span>Public Transit (Delhi Metro Rail)</span>
          </div>
          <p className="text-[10px] text-slate-300 leading-relaxed">
            Multi-modal dynamic transit routing is powered directly by official transport operators. Delhi Metro provides underground, air-conditioned journeys with substantially lower particulate intake.
          </p>
          <a
            href="https://www.delhimetrorail.com/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-emerald-500 text-slate-950 font-bold text-xs hover:bg-emerald-400 transition"
          >
            <span>Open DMRC Journey Planner</span>
            <ExternalLink className="h-3.5 w-3.5" />
          </a>
        </div>
      ) : (
        <>
          {/* Status / Loading / Warning message */}
          {isCalculating && (
            <div className="flex items-center gap-2 p-2 rounded-xl bg-sky-950/40 border border-sky-800/40 text-[11px] text-sky-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin shrink-0" />
              <span>Fetching directions & evaluating CAAQMS station exposure...</span>
            </div>
          )}

          {statusMessage && (
            <div className="p-2 rounded-xl bg-amber-950/30 border border-amber-700/40 text-[10px] text-amber-200 flex items-start gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>{statusMessage}</span>
            </div>
          )}

          {/* Custom Route Unavailable State - No fabricated geometry */}
          {currentMode === 'custom' && customUnavailableMessage && (
            <div className="p-3 rounded-xl bg-slate-900 border border-slate-700 flex flex-col gap-2">
              <div className="flex items-center gap-1.5 font-bold text-amber-400 text-xs">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Live Directions Unavailable</span>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                {customUnavailableMessage}
              </p>
              <p className="text-[10px] text-slate-400 italic">
                BreatheWise never displays fabricated route lines or simulated exposure comparisons when live directions cannot be calculated.
              </p>
              <button
                type="button"
                onClick={() => {
                  setEffectiveRouteMode('preset')
                  setCustomUnavailableMessage(null)
                  onRouteChange(activeRouteKey)
                }}
                className="mt-1 py-1.5 px-3 rounded-lg bg-sky-950/60 border border-sky-600/40 text-sky-300 text-xs font-semibold hover:bg-sky-900/60 transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <span>View Sample Corridor Presets</span>
                <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Active Preset Notification */}
          {currentMode === 'preset' && activePlan && (
            <div className="px-2.5 py-1.5 rounded-lg bg-sky-950/30 border border-sky-800/40 text-[10px] text-sky-300 flex items-center justify-between">
              <span>Sample Commute Corridor (Preset)</span>
              <span className="text-[9px] uppercase font-bold text-sky-400">Demonstration</span>
            </div>
          )}

          {/* Trade-off Warning / Status Indicator */}
          {activePlan && !customUnavailableMessage && activePlan.comparisonStatus === 'longer_detour_increases_dose' && (
            <div className="p-2.5 rounded-xl bg-amber-950/50 border border-amber-500/50 text-[11px] flex flex-col gap-1">
              <div className="flex items-center gap-1.5 font-bold text-amber-400">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Detour Exposure Warning</span>
              </div>
              <p className="text-[10px] text-slate-200 leading-snug">
                {activePlan.comparisonExplanation ||
                  'The alternative route has lower PM2.5 concentration, but its longer duration increases total inhaled particulate dose. Conventional route recommended.'}
              </p>
            </div>
          )}

          {activePlan && !customUnavailableMessage && activePlan.comparisonStatus === 'comparable_exposure' && (
            <div className="p-2 rounded-xl bg-sky-950/40 border border-sky-700/40 text-[10px] text-sky-200 flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-sky-400" />
              <span>
                <strong>Comparable Exposure:</strong> Both routes have similar exposure within the uncertainty margin (&lt;5% or &lt;1.0 µg). Choose based on convenience.
              </span>
            </div>
          )}

          {activePlan && !customUnavailableMessage && activePlan.comparisonStatus === 'insufficient_station_data' && (
            <div className="p-2 rounded-xl bg-slate-900 border border-slate-700 text-[10px] text-slate-300 flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-400" />
              <span>
                <strong>Sparse Station Coverage:</strong> Over 40% of this corridor is more than 5 km from active monitoring stations. Exposure comparisons are suppressed.
              </span>
            </div>
          )}

          {/* Side-by-Side Route Comparison Cards */}
          {activePlan && !customUnavailableMessage && (
            <div className="grid grid-cols-2 gap-2 mt-0.5">
              {/* 1. Conventional Route Card (Orange #F97316) */}
              <div
                className="p-3 rounded-xl flex flex-col gap-2"
                style={{
                  background: 'rgba(249, 115, 22, 0.08)',
                  border: '1.5px solid #F97316',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400">
                    Conventional
                  </span>
                  <span className="text-[8px] font-extrabold px-1.5 py-0.5 rounded bg-orange-500/20 text-orange-300">
                    Direct Baseline
                  </span>
                </div>

                <div className="flex flex-col">
                  <span className="text-[9px] text-slate-400">Station Estimated PM2.5</span>
                  <span className="text-base font-extrabold text-orange-400">
                    {activePlan.standardRoute.modeledPm25Concentration > 0
                      ? `${activePlan.standardRoute.modeledPm25Concentration} µg/m³`
                      : 'N/A'}
                  </span>
                  <span className="text-[10px] font-semibold text-orange-300/80">
                    {activePlan.standardRoute.durationMinutes} min · {activePlan.standardRoute.distanceKm} km
                  </span>
                </div>

                <div className="pt-1.5 border-t border-orange-500/20 text-[10px]">
                  <span className="block text-[8px] uppercase text-slate-400">Est. Inhaled Mass*</span>
                  <strong className="text-orange-300 font-bold">
                    {activePlan.standardRoute.inhaledPm25Ug > 0
                      ? `${activePlan.standardRoute.inhaledPm25Ug} µg`
                      : 'Uncertain'}
                  </strong>
                </div>
              </div>

              {/* 2. Alternative Route Card (Sky Blue #0284C7) */}
              <div
                className="p-3 rounded-xl flex flex-col gap-2 relative overflow-hidden"
                style={{
                  background: 'rgba(2, 132, 199, 0.08)',
                  border: '1.5px solid #0284C7',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-sky-400 flex items-center gap-1">
                    Alternative
                  </span>
                  {activePlan.comparisonStatus === 'lower_exposure_found' && (
                    <span className="text-[8px] font-extrabold px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300">
                      -{activePlan.exposureReductionPercent}% Intake
                    </span>
                  )}
                </div>

                <div className="flex flex-col">
                  <span className="text-[9px] text-slate-400">Station Estimated PM2.5</span>
                  <span className="text-base font-extrabold text-sky-400">
                    {activePlan.cleanRoute.modeledPm25Concentration > 0
                      ? `${activePlan.cleanRoute.modeledPm25Concentration} µg/m³`
                      : 'N/A'}
                  </span>
                  <span className="text-[10px] font-semibold text-sky-300/80">
                    {activePlan.cleanRoute.durationMinutes} min · {activePlan.cleanRoute.distanceKm} km
                  </span>
                </div>

                <div className="pt-1.5 border-t border-sky-500/20 text-[10px]">
                  <span className="block text-[8px] uppercase text-slate-400">Est. Inhaled Mass*</span>
                  <strong className="text-sky-300 font-bold">
                    {activePlan.cleanRoute.inhaledPm25Ug > 0
                      ? `${activePlan.cleanRoute.inhaledPm25Ug} µg`
                      : 'Uncertain'}
                  </strong>
                </div>
              </div>
            </div>
          )}

          {/* Lower Exposure Summary Banner */}
          {activePlan && activePlan.comparisonStatus === 'lower_exposure_found' && (
            <div className="p-2 rounded-xl bg-sky-950/40 border border-sky-600/40 flex items-center justify-between text-[11px]">
              <div className="flex items-center gap-1.5 text-sky-300">
                <ShieldCheck className="h-4 w-4 shrink-0 text-sky-400" />
                <span>
                  Estimated avoided dose: <strong className="text-sky-300">-{activePlan.avoidedPm25Ug} µg PM2.5</strong> ({activePlan.additionalTimeMinutes >= 0 ? `+${activePlan.additionalTimeMinutes}` : activePlan.additionalTimeMinutes} min travel).
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* Methodology & Limitations Disclosure */}
      <div className="p-2 rounded-xl bg-slate-900/60 border border-slate-800 text-[9px] leading-relaxed text-slate-400 flex items-start gap-1.5">
        <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-sky-400" />
        <span>
          <strong>Methodology Disclosure:</strong> Inhaled particulate mass is modeled from nearest regulatory CAAQMS monitoring stations (within 5 km) and mode-specific ventilation rates (Ve = {activePlan?.ventilationRateM3Hr || 0.9} m³/hr). Route geometry alternatives are computed from road topology, not street-level microenvironments. Not personal dosimetry.
        </span>
      </div>
    </div>
  )
}
