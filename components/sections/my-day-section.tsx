'use client'

import { useState, useEffect } from 'react'
import {
  Calendar,
  Clock,
  Train,
  Dumbbell,
  HelpCircle,
  AlertTriangle,
  CheckCircle2,
  Plus,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Navigation,
  TrendingDown,
  Info,
  RefreshCw,
  Bot,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { createClient } from '@/lib/supabase/client'
import { fetchUserProfile, updateUserProfile } from '@/lib/supabase/profile'

interface ScheduledActivity {
  id: string
  time: string
  title: string
  type: 'commute' | 'exercise' | 'work' | 'outdoor'
  isOutdoor: boolean
  exposureScore: number // µg PM2.5 inhaled
  status: 'recommended' | 'warning' | 'optimal'
  advice: string
}

const INITIAL_ACTIVITIES: ScheduledActivity[] = [
  {
    id: '1',
    time: '07:30',
    title: 'Morning Jog in Park',
    type: 'exercise',
    isOutdoor: true,
    exposureScore: 48,
    status: 'warning',
    advice: 'Shift indoors into HEPA-filtered room; outdoor aerobic exercise unsafe at AQI > 200',
  },
  {
    id: '2',
    time: '08:45',
    title: 'Office Commute to Cyber City',
    type: 'commute',
    isOutdoor: false,
    exposureScore: 16,
    status: 'optimal',
    advice: 'Delhi Metro Yellow Line (filtered cabin, -40% vs Ring Road)',
  },
  {
    id: '3',
    time: '13:15',
    title: 'Lunch Walk & Errand',
    type: 'outdoor',
    isOutdoor: true,
    exposureScore: 18,
    status: 'recommended',
    advice: 'Short outdoor errand; verify real-time station AQI & ozone before walking',
  },
  {
    id: '4',
    time: '18:30',
    title: 'Return Commute via Outer Ring',
    type: 'commute',
    isOutdoor: false,
    exposureScore: 32,
    status: 'warning',
    advice: 'Heavy vehicular trapping: ensure car recirculate mode is ON',
  },
]

export function MyDaySection({ isStandalone = false }: { isStandalone?: boolean }) {
  const [activities, setActivities] = useState<ScheduledActivity[]>(INITIAL_ACTIVITIES)
  const [maskUsed, setMaskUsed] = useState(true)
  const [commuteMode, setCommuteMode] = useState<'metro' | 'car' | 'twowheeler'>('metro')
  const [workoutShifted, setWorkoutShifted] = useState(false)
  const [purifierOvernight, setPurifierOvernight] = useState(true)
  const [liveObservation, setLiveObservation] = useState<any>(null)

  // Fetch live observation for selected station
  useEffect(() => {
    const targetId = (typeof window !== 'undefined' ? localStorage.getItem('bw_selected_station_id') : null) || '235'
    fetch(`/api/aqi/live?stationId=${targetId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.station) setLiveObservation(data)
      })
      .catch(() => {})
  }, [])

  // Hydrate user's saved commute mode from hosted profile
  useEffect(() => {
    try {
      const supabase = createClient()
      supabase.auth.getUser().then(({ data: { user } }) => {
        if (user) {
          fetchUserProfile(supabase, user.id).then(({ profile }) => {
            if (profile?.commute_mode) {
              const cm = profile.commute_mode.toLowerCase()
              if (cm.includes('metro') || cm.includes('rail')) setCommuteMode('metro')
              else if (cm.includes('car')) setCommuteMode('car')
              else if (cm.includes('two') || cm.includes('bike') || cm.includes('scooter')) setCommuteMode('twowheeler')
            }
          })
        }
      })
    } catch {}
  }, [])

  // Persist commute mode selection back to profile
  const handleCommuteModeChange = async (mode: 'metro' | 'car' | 'twowheeler') => {
    setCommuteMode(mode)
    try {
      const supabase = createClient()
      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        await updateUserProfile(supabase, user.id, {
          commute_mode: mode,
        })
      }
    } catch {}
  }

  // Simulation state
  const [simulating, setSimulating] = useState(false)
  const [scenarioReport, setScenarioReport] = useState<{
    summary?: string
    modeledDeltaPct?: number
    avoidedUg?: number
    modelStatus?: string
    calculationMethodology?: string
    sourceReference?: string
    assumptions?: string[]
    limitations?: string[]
  } | null>(null)

  // What-If live dosage computation
  const baseExposure = activities.reduce((acc, curr) => acc + curr.exposureScore, 0)
  const commuteDelta = commuteMode === 'metro' ? -16 : commuteMode === 'car' ? -4 : +28
  const workoutDelta = workoutShifted ? -34 : 0
  const maskDelta = maskUsed ? -18 : 0
  const netEstimatedExposure = Math.max(12, baseExposure + commuteDelta + workoutDelta + maskDelta)
  const reductionPct = Math.round(((baseExposure - netEstimatedExposure) / baseExposure) * 100)

  async function runWhatIfSimulation(scenarioType: 'workout-shift' | 'commute-shift' | 'mask-adherence') {
    setSimulating(true)
    try {
      const liveAqi = liveObservation?.cpcbAqi?.status === 'valid' ? liveObservation.cpcbAqi.aqi : 240
      const livePm25 = liveObservation?.pollutants?.find((p: any) => p.name.toLowerCase() === 'pm2.5')?.value || 95
      const stationName = liveObservation?.station?.name || 'Delhi NCR Regional Station'
      const stationId = liveObservation?.station?.id || 235

      const res = await fetch('/api/ai/what-if', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          scenarioType,
          context: {
            environment: {
              aqi: liveAqi,
              category: liveObservation?.cpcbAqi?.category || 'poor',
              dominantPollutant: liveObservation?.cpcbAqi?.dominantPollutant || 'pm2.5',
              pollutants: { 'pm2.5': { value: livePm25, unit: 'µg/m³' } },
              stationName,
              stationId,
              observedAtUtc: liveObservation?.observedAtUtc || new Date().toISOString(),
              isStale: false,
            },
            user: {
              ageGroup: 'adult',
              sensitivities: [],
              commuteMode: commuteMode === 'car' ? 'car-ac' : commuteMode,
              workoutTiming: workoutShifted ? 'afternoon' : 'morning',
              hasIndoorPurifier: purifierOvernight,
              homeFloorAreaSqFt: 220,
              budgetTier: 'medium',
            },
          },
        }),
      })

      if (res.ok) {
        const data = await res.json()
        setScenarioReport({
          summary: data.simulation?.baselineDescription || data.aiExplanation,
          modeledDeltaPct: data.simulation?.modeledExposureDeltaPct,
          avoidedUg: data.simulation?.inhaledPm25AvoidedUgApprox,
          modelStatus: data.simulation?.modelStatus || 'Illustrative unvalidated model — not a measured result',
          calculationMethodology: data.simulation?.calculationMethodology,
          sourceReference: data.simulation?.sourceReference,
          assumptions: data.simulation?.assumptions,
          limitations: data.simulation?.limitations,
        })
      }
    } catch (err) {
      console.error('What-If simulation error:', err)
    } finally {
      setSimulating(false)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div
        className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b"
        style={{ borderColor: 'var(--bw-border)' }}
      >
        <div className="flex items-center gap-2">
          {!isStandalone && (
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg"
              style={{ background: 'var(--bw-primary-muted)', color: 'var(--bw-primary)' }}
            >
              <Calendar className="h-4 w-4" />
            </span>
          )}
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--bw-text)' }}>
              My Day — Pollution-Aware Daily Planner
            </h2>
            <p className="text-xs font-semibold text-sky-400 mt-1">
              Optimize your daily commute and schedule to minimize peak pollution exposure.
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--bw-text-muted)' }}>
              Schedule optimization, commute route exposure shift, safe workout windows and What-If scenario explorer.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <div
            className="px-3 py-1.5 rounded-xl text-xs font-mono font-bold flex items-center gap-2"
            style={{
              background: 'var(--bw-surface-2)',
              border: '1px solid var(--bw-border)',
              color: 'var(--bw-primary)',
            }}
          >
            <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-semibold border border-slate-700">
              Sample Routine
            </span>
            <span>
              Inhaled PM2.5: {netEstimatedExposure} µg (
              {reductionPct > 0 ? `-${reductionPct}%` : 'Baseline'})
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid: Left = Schedule & Timeline, Right = Commute & What-If */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Schedule Timeline (7 cols) */}
        <div className="lg:col-span-7 flex flex-col gap-5">
          <div
            className="p-5 rounded-2xl flex flex-col gap-4"
            style={{ background: 'var(--bw-surface-1)', border: '1px solid var(--bw-border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold" style={{ color: 'var(--bw-text)' }}>
                  Today&apos;s Scheduled Activities
                </h3>
                <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded-full bg-slate-800 text-sky-400 border border-slate-700">
                  Sample Profile
                </span>
              </div>
              <span className="text-xs font-mono text-[var(--bw-text-subtle)]">
                {activities.length} Activities Tracked
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              Illustrative routine profile. Add or customize activities to model your personal exposure.
            </p>

            <div className="space-y-3">
              {activities.map((act) => (
                <div
                  key={act.id}
                  className="p-3.5 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                  }}
                >
                  <div className="flex items-start gap-3">
                    <span
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold"
                      style={{ background: 'var(--bw-surface-3)', color: 'var(--bw-primary)' }}
                    >
                      {act.time}
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                          {act.title}
                        </p>
                        <span
                          className="text-[10px] font-mono px-2 py-0.2 rounded-full"
                          style={{
                            background: act.isOutdoor
                              ? 'rgba(239, 68, 68, 0.15)'
                              : 'rgba(34, 197, 94, 0.15)',
                            color: act.isOutdoor ? '#EF4444' : '#22C55E',
                          }}
                        >
                          {act.isOutdoor ? 'Outdoor' : 'Indoor / Filtered'}
                        </span>
                      </div>
                      <p className="text-[11px] mt-1 leading-snug" style={{ color: 'var(--bw-text-muted)' }}>
                        {act.advice}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                    <span
                      className="text-[11px] font-mono font-bold"
                      style={{
                        color:
                          act.status === 'warning'
                            ? '#EF4444'
                            : act.status === 'optimal'
                            ? '#22C55E'
                            : 'var(--bw-primary)',
                      }}
                    >
                      ~{act.exposureScore} µg PM2.5
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Exercise Window Timeline Guide */}
            <div
              className="mt-2 p-4 rounded-xl space-y-2 border"
              style={{ borderColor: 'var(--bw-border)', background: 'var(--bw-surface-2)' }}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Dumbbell className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                  <h4 className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                    Air Quality-Dependent Workout Advisory
                  </h4>
                </div>
                <button
                  onClick={() => runWhatIfSimulation('workout-shift')}
                  disabled={simulating}
                  className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded cursor-pointer transition-all"
                  style={{
                    background: 'rgba(212, 255, 36, 0.15)',
                    color: '#D4FF24',
                    border: '1px solid rgba(212, 255, 36, 0.3)',
                  }}
                >
                  {simulating ? 'Modeling...' : 'Model Workout Shift →'}
                </button>
              </div>
              <p className="text-[11px]" style={{ color: 'var(--bw-text-muted)' }}>
                Workout safety is determined by verified live AQI and pollutant concentrations—do not assume afternoons are automatically safe. In winter, particulate inversion can persist all day, and sunny afternoons often produce elevated photochemical Ozone (O3).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-center font-mono text-[11px]">
                <div className="p-2 rounded-lg bg-red-500/10 text-red-400 border border-red-500/20">
                  <span className="block font-bold">AQI &gt; 200 (Poor–Severe)</span>
                  <span className="text-[10px]">Hazardous (Train Indoors with HEPA)</span>
                </div>
                <div className="p-2 rounded-lg bg-amber-500/10 text-amber-400 border border-amber-500/20">
                  <span className="block font-bold">Sunny Afternoons</span>
                  <span className="text-[10px]">Check Ozone (O3 Triggers Spasm)</span>
                </div>
                <div className="p-2 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                  <span className="block font-bold">AQI &le; 100 & Low O3</span>
                  <span className="text-[10px]">Conditionally Safe (Verify Live CAAQMS)</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Commute Alternatives & What-If Explorer (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-5">
          {/* Commute Alternatives Comparison */}
          <div
            className="p-5 rounded-2xl flex flex-col gap-4"
            style={{ background: 'var(--bw-surface-1)', border: '1px solid var(--bw-border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Train className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                <h3 className="text-base font-bold" style={{ color: 'var(--bw-text)' }}>
                  Commute Exposure Shift
                </h3>
              </div>
              <button
                onClick={() => runWhatIfSimulation('commute-shift')}
                disabled={simulating}
                className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded cursor-pointer transition-all"
                style={{
                  background: 'rgba(21, 88, 201, 0.2)',
                  color: 'var(--bw-primary)',
                  border: '1px solid rgba(21, 88, 201, 0.4)',
                }}
              >
                Model Route →
              </button>
            </div>
            <p className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
              Choose your transit mode to recalculate particulate inhalation and travel carbon footprint.
            </p>

            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'metro', label: 'Metro Rail', delta: '-42% PM2.5', icon: '🚇' },
                { id: 'car', label: 'AC Car', delta: '-12% PM2.5', icon: '🚗' },
                { id: 'twowheeler', label: 'Two-Wheeler', delta: '+120% PM2.5', icon: '🛵' },
              ].map((m) => {
                const isSelected = commuteMode === m.id
                return (
                  <button
                    key={m.id}
                    onClick={() => handleCommuteModeChange(m.id as any)}
                    className="p-3 rounded-xl flex flex-col items-center justify-center text-center cursor-pointer transition-all"
                    style={{
                      background: isSelected ? 'var(--bw-surface-3)' : 'var(--bw-surface-2)',
                      border: isSelected ? '1.5px solid var(--bw-primary)' : '1px solid var(--bw-border)',
                      boxShadow: isSelected ? '0 0 12px var(--bw-glow)' : 'none',
                    }}
                  >
                    <span className="text-lg mb-1">{m.icon}</span>
                    <span className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                      {m.label}
                    </span>
                    <span
                      className="text-[10px] mt-0.5"
                      style={{ color: m.id === 'twowheeler' ? '#EF4444' : 'var(--bw-primary)' }}
                    >
                      {m.delta}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Interactive What-If Scenario Simulator */}
          <div
            className="p-5 rounded-2xl flex flex-col gap-4"
            style={{ background: 'var(--bw-surface-1)', border: '1px solid var(--bw-border)' }}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <HelpCircle className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                <h3 className="text-base font-bold" style={{ color: 'var(--bw-text)' }}>
                  What-If Scenario Assistant
                </h3>
              </div>
              <span
                className="text-[10px] font-mono px-2 py-0.5 rounded font-bold"
                style={{
                  background: 'rgba(212, 255, 36, 0.12)',
                  color: '#D4FF24',
                  border: '1px solid rgba(212, 255, 36, 0.3)',
                }}
              >
                Deterministic + Gemini
              </span>
            </div>
            <p className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
              Simulate adaptive adjustments to see immediate impact on your cumulative daily exposure score.
            </p>

            <div className="space-y-3 pt-1">
              <label
                className="flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all"
                style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
              >
                <div>
                  <p className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                    Wear N95 Mask during outdoor segments
                  </p>
                  <p className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                    Filters &gt;95% of fine PM2.5 particulates
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={maskUsed}
                  onChange={(e) => setMaskUsed(e.target.checked)}
                  className="h-4 w-4 accent-[var(--bw-primary)] cursor-pointer"
                />
              </label>

              <label
                className="flex items-center justify-between p-3 rounded-xl cursor-pointer transition-all"
                style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
              >
                <div>
                  <p className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                    Shift aerobic workout indoors to HEPA room
                  </p>
                  <p className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                    Eliminates high-ventilation outdoor particulate inhalation
                  </p>
                </div>
                <input
                  type="checkbox"
                  checked={workoutShifted}
                  onChange={(e) => setWorkoutShifted(e.target.checked)}
                  className="h-4 w-4 accent-[var(--bw-primary)] cursor-pointer"
                />
              </label>
            </div>

            {/* Impact Calculation Result Callout */}
            <div
              className="p-3.5 rounded-xl flex items-center justify-between mt-2"
              style={{
                background: 'rgba(21, 88, 201, 0.12)',
                border: '1px solid rgba(21, 88, 201, 0.3)',
              }}
            >
              <div>
                <p className="text-[11px] font-medium" style={{ color: 'var(--bw-text-muted)' }}>
                  Simulated Net Daily Exposure:
                </p>
                <p className="text-base font-bold font-mono" style={{ color: 'var(--bw-primary)' }}>
                  {netEstimatedExposure} µg PM2.5{' '}
                  <span className="text-xs font-normal">
                    ({reductionPct > 0 ? `-${reductionPct}% Inhalation` : 'Baseline'})
                  </span>
                </p>
              </div>
              <Sparkles className="h-5 w-5" style={{ color: 'var(--bw-primary)' }} />
            </div>

            {/* Detailed Scenario Report if run */}
            {scenarioReport && (
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 rounded-xl border text-xs flex flex-col gap-2"
                style={{
                  background: 'rgba(212, 255, 36, 0.05)',
                  borderColor: 'rgba(212, 255, 36, 0.25)',
                }}
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold" style={{ color: '#D4FF24' }}>
                    <Bot className="h-3.5 w-3.5" />
                    <span>Modeled Particulate Shift</span>
                  </div>
                  <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                    Unvalidated Model
                  </span>
                </div>
                <p className="text-[10px] text-amber-200/80 font-mono italic">
                  Notice: Illustrative unvalidated mathematical model — not a measured clinical outcome.
                </p>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--bw-text)' }}>
                  {scenarioReport.summary}
                </p>
                {scenarioReport.modeledDeltaPct && (
                  <div className="font-mono text-[11px] font-bold text-[var(--bw-primary)]">
                    Estimated Inhalation Shift: -{scenarioReport.modeledDeltaPct}% (~{scenarioReport.avoidedUg} µg PM2.5 avoided)
                  </div>
                )}
                {scenarioReport.calculationMethodology && (
                  <div className="text-[10px] text-[var(--bw-text-subtle)] font-mono border-t pt-1 border-[var(--bw-border)]">
                    <strong>Methodology:</strong> {scenarioReport.calculationMethodology}
                  </div>
                )}
                {scenarioReport.sourceReference && (
                  <div className="text-[10px] text-[var(--bw-text-subtle)] font-mono">
                    <strong>Source:</strong> {scenarioReport.sourceReference}
                  </div>
                )}
                {scenarioReport.assumptions && scenarioReport.assumptions.length > 0 && (
                  <div className="text-[10px] text-[var(--bw-text-subtle)] space-y-0.5 border-t pt-1.5 border-[var(--bw-border)]">
                    <span className="font-semibold block text-[var(--bw-text)]">Key Assumptions & Limitations:</span>
                    {scenarioReport.assumptions.slice(0, 2).map((a, i) => (
                      <p key={i}>• {a}</p>
                    ))}
                    {scenarioReport.limitations?.slice(0, 1).map((l, i) => (
                      <p key={i} className="text-amber-300/80">• Caveat: {l}</p>
                    ))}
                  </div>
                )}
              </motion.div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
