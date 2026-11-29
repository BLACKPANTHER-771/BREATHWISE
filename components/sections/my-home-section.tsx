'use client'

import { useState, useEffect } from 'react'
import {
  Home, Wind, ShieldCheck, Users, Plus, CheckCircle2,
  Sparkles, Sliders, ArrowUpRight, Trash2, Check, X, Info
} from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  fetchUserRooms,
  createRoom,
  deleteRoom,
  fetchHouseholdMembers,
  createHouseholdMember,
  deleteHouseholdMember,
  saveIndoorAssessment,
} from '@/lib/supabase/home-service'
import {
  calculateIndoorPm25Estimate,
  loadScopedRooms,
  saveScopedRooms,
  clearScopedRooms,
} from '@/lib/personalization/indoor-model'
import type { RoomAudit, HouseholdMember, VentilationRating, AgeGroup } from '@/lib/supabase/types'

interface DisplayRoom {
  id: string
  name: string
  size: string
  aqi: number
  status: string
  purifier: string
  filterLife: string
  hasHepa: boolean
  isCustom?: boolean
  isDemo?: boolean
}

interface DisplayMember {
  id: string
  name: string
  role: string
  risk: string
  conditions: string
  maskDefault: string
  isCustom?: boolean
  isDemo?: boolean
}

const DEMO_TEMPLATE_ROOMS: DisplayRoom[] = [
  { id: 'demo-1', name: 'Master Bedroom', size: '220 sq ft (20 m²)', aqi: 25, status: 'Clean', purifier: 'Coway Airmega 150 (Active)', filterLife: '78%', hasHepa: true, isCustom: true, isDemo: true },
  { id: 'demo-2', name: 'Living Room', size: '380 sq ft (35 m²)', aqi: 72, status: 'Moderate', purifier: 'Philips 2000i (Standby)', filterLife: '42%', hasHepa: true, isCustom: true, isDemo: true },
  { id: 'demo-3', name: "Kid's Room", size: '160 sq ft (15 m²)', aqi: 22, status: 'Clean', purifier: 'Mi Smart Air 4 (Active)', filterLife: '89%', hasHepa: true, isCustom: true, isDemo: true },
  { id: 'demo-4', name: 'Home Office', size: '140 sq ft (13 m²)', aqi: 95, status: 'Poor', purifier: 'Natural Ventilation Only', filterLife: 'N/A', hasHepa: false, isCustom: true, isDemo: true },
]

const DEMO_TEMPLATE_MEMBERS: DisplayMember[] = [
  { id: 'demo-1', name: 'Dev (You)', role: 'Self', risk: 'Low', conditions: 'None', maskDefault: 'N95 on Severe', isCustom: true, isDemo: true },
  { id: 'demo-2', name: 'Priya (Partner)', role: 'Adult', risk: 'Moderate', conditions: 'Seasonal Rhinitis', maskDefault: 'N95 on Poor+', isCustom: true, isDemo: true },
  { id: 'demo-3', name: 'Aarav (Son)', role: 'Child (5y)', risk: 'High', conditions: 'Mild Asthma', maskDefault: 'P100 / Indoor HEPA priority', isCustom: true, isDemo: true },
  { id: 'demo-4', name: 'Kavita (Mother)', role: 'Senior (68y)', risk: 'High', conditions: 'Cardiovascular history', maskDefault: 'Stay indoors when AQI > 200', isCustom: true, isDemo: true },
]

export function MyHomeSection({ isStandalone = false }: { isStandalone?: boolean }) {
  const [userId, setUserId] = useState<string | null>(null)
  const [rooms, setRooms] = useState<DisplayRoom[]>([])
  const [selectedRoom, setSelectedRoom] = useState<DisplayRoom | null>(null)
  const [householdMembers, setHouseholdMembers] = useState<DisplayMember[]>([])
  const [roomArea, setRoomArea] = useState<number>(200)
  const [targetACH, setTargetACH] = useState<number>(4)
  const [showAddRoom, setShowAddRoom] = useState(false)
  const [showAddMember, setShowAddMember] = useState(false)
  const [cadrSavedNotice, setCadrSavedNotice] = useState(false)

  // New room form state
  const [newRoomName, setNewRoomName] = useState('')
  const [newRoomArea, setNewRoomArea] = useState('20')
  const [newRoomPurifierModel, setNewRoomPurifierModel] = useState('')
  const [newRoomHasHepa, setNewRoomHasHepa] = useState(true)
  const [newRoomVentilation, setNewRoomVentilation] = useState<VentilationRating>('moderate')

  // New member form state
  const [newMemberName, setNewMemberName] = useState('')
  const [newMemberRole, setNewMemberRole] = useState('')
  const [newMemberAgeGroup, setNewMemberAgeGroup] = useState<AgeGroup>('adult')
  const [newMemberConditions, setNewMemberConditions] = useState('')

  const [liveOutdoor, setLiveOutdoor] = useState<{
    pm25: number
    stationName: string
    observedAt: string
  } | null>(null)

  const isViewingDemo = rooms.some((r) => r.isDemo)

  // Hydrate user rooms & household members from hosted Supabase or user-scoped storage
  useEffect(() => {
    try {
      const supabase = createClient()

      // Fetch live outdoor baseline for indoor infiltration modeling
      fetch('/api/aqi/live')
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.reading) {
            const pm25Val = data.reading.pollutants?.find(
              (p: any) => p.name.toLowerCase() === 'pm25' || p.name.toLowerCase() === 'pm2.5'
            )?.value
            setLiveOutdoor({
              pm25: pm25Val ?? (data.reading.aqi ? Math.round(data.reading.aqi * 0.6) : 120),
              stationName: data.reading.stationName || 'Regional Delhi NCR',
              observedAt: data.reading.observedAt || new Date().toISOString(),
            })
          }
        })
        .catch(() => {})

      const hydrateHome = async (currentUserId?: string | null) => {
        if (currentUserId) {
          setUserId(currentUserId)

          // Canonical source: hosted Supabase
          const { rooms: dbRooms } = await fetchUserRooms(supabase, currentUserId)
          if (dbRooms && dbRooms.length > 0) {
            const mappedRooms: DisplayRoom[] = dbRooms.map((r) => {
              const est = calculateIndoorPm25Estimate({
                outdoorPm25: liveOutdoor?.pm25 ?? 150,
                outdoorTimestamp: liveOutdoor?.observedAt,
                outdoorStationName: liveOutdoor?.stationName,
                room: r,
              })
              return {
                id: r.id,
                name: r.name,
                size: `${(r.area_sqm * 10.76).toFixed(0)} sq ft (${r.area_sqm} m²)`,
                aqi: est.indoorPm25 ?? (r.has_hepa ? 26 : 75),
                status: est.category === 'good' ? 'Clean' : est.category === 'satisfactory' ? 'Good' : 'Moderate',
                purifier: r.air_purifier_model ? `${r.air_purifier_model} (Active)` : (r.has_hepa ? 'HEPA Purifier (Active)' : 'Natural Ventilation'),
                filterLife: r.has_hepa ? '85%' : 'N/A',
                hasHepa: r.has_hepa,
                isCustom: true,
                isDemo: false,
              }
            })
            setRooms(mappedRooms)
            setSelectedRoom(mappedRooms[0])
            saveScopedRooms(currentUserId, dbRooms)
          } else {
            // Local scoped cache for this authenticated user
            const scoped = loadScopedRooms(currentUserId)
            if (scoped && scoped.length > 0) {
              setRooms(scoped as DisplayRoom[])
              setSelectedRoom(scoped[0] as DisplayRoom)
            } else {
              setRooms([])
              setSelectedRoom(null)
            }
          }

          // Fetch persisted household members
          const { members: dbMembers } = await fetchHouseholdMembers(supabase, currentUserId)
          if (dbMembers && dbMembers.length > 0) {
            const mappedMembers: DisplayMember[] = dbMembers.map((m) => {
              const hasAsthmaOrCardio = m.health_vulnerabilities.some(v => v.toLowerCase().includes('asthma') || v.toLowerCase().includes('cardio'))
              const hasRhinitis = m.health_vulnerabilities.some(v => v.toLowerCase().includes('rhinitis') || v.toLowerCase().includes('allergy'))
              return {
                id: m.id,
                name: m.name,
                role: m.relationship || m.age_group || 'Family Member',
                risk: hasAsthmaOrCardio ? 'High' : hasRhinitis ? 'Moderate' : 'Low',
                conditions: m.health_vulnerabilities.length > 0 ? m.health_vulnerabilities.join(', ') : 'None',
                maskDefault: hasAsthmaOrCardio ? 'Stay indoors when AQI > 200' : 'N95 on Poor+',
                isCustom: true,
                isDemo: false,
              }
            })
            setHouseholdMembers(mappedMembers)
          } else {
            setHouseholdMembers([])
          }
        } else {
          // Unauthenticated guest
          setUserId(null)
          const scoped = loadScopedRooms(null)
          if (scoped && scoped.length > 0) {
            setRooms(scoped as DisplayRoom[])
            setSelectedRoom(scoped[0] as DisplayRoom)
          } else {
            setRooms([])
            setSelectedRoom(null)
          }
          setHouseholdMembers([])
        }
      }

      supabase.auth.getUser().then(({ data: { user } }) => {
        hydrateHome(user ? user.id : null)
      })

      // Strict user isolation on auth change
      const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
        if (event === 'SIGNED_OUT') {
          setRooms([])
          setSelectedRoom(null)
          setHouseholdMembers([])
          setUserId(null)
        } else if (event === 'SIGNED_IN' && session?.user) {
          hydrateHome(session.user.id)
        }
      })

      return () => {
        authListener?.subscription.unsubscribe()
      }
    } catch {}
  }, [liveOutdoor?.pm25])

  // CADR formula: CFM = Area * 9 * ACH / 60
  const requiredCADR = Math.round(roomArea * 9 * targetACH / 60)
  const requiredCADR_m3h = Math.round(requiredCADR * 1.7)

  const handleLoadDemoTemplate = () => {
    setRooms(DEMO_TEMPLATE_ROOMS)
    setSelectedRoom(DEMO_TEMPLATE_ROOMS[0])
    setHouseholdMembers(DEMO_TEMPLATE_MEMBERS)
    saveScopedRooms(userId, DEMO_TEMPLATE_ROOMS as any)
  }

  const handleClearDemoTemplate = () => {
    setRooms([])
    setSelectedRoom(null)
    setHouseholdMembers([])
    clearScopedRooms(userId)
  }

  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newRoomName) return

    const areaNum = parseFloat(newRoomArea) || 20
    const est = calculateIndoorPm25Estimate({
      outdoorPm25: liveOutdoor?.pm25 ?? 150,
      outdoorTimestamp: liveOutdoor?.observedAt,
      outdoorStationName: liveOutdoor?.stationName,
      room: {
        area_sqm: areaNum,
        ventilation_rating: newRoomVentilation,
        has_hepa: newRoomHasHepa,
        air_purifier_model: newRoomPurifierModel || null,
        filter_last_replaced: new Date().toISOString(),
      },
    })

    const newDisplayRoom: DisplayRoom = {
      id: `local-${Date.now()}`,
      name: newRoomName,
      size: `${(areaNum * 10.76).toFixed(0)} sq ft (${areaNum} m²)`,
      aqi: est.indoorPm25 ?? (newRoomHasHepa ? 26 : 75),
      status: est.category === 'good' ? 'Clean' : est.category === 'satisfactory' ? 'Good' : 'Moderate',
      purifier: newRoomPurifierModel || (newRoomHasHepa ? 'True HEPA (Active)' : 'Natural Ventilation'),
      filterLife: newRoomHasHepa ? '100%' : 'N/A',
      hasHepa: newRoomHasHepa,
      isCustom: true,
      isDemo: false,
    }

    if (userId) {
      try {
        const supabase = createClient()
        const { room: created } = await createRoom(supabase, userId, {
          name: newRoomName,
          area_sqm: areaNum,
          floor_number: 1,
          ventilation_rating: newRoomVentilation,
          air_purifier_model: newRoomPurifierModel || null,
          has_hepa: newRoomHasHepa,
          has_ac: true,
          has_plants: false,
          filter_last_replaced: new Date().toISOString(),
        })
        if (created) {
          newDisplayRoom.id = created.id
        }
      } catch {}
    }

    setRooms((prev) => {
      const next = [...prev, newDisplayRoom]
      saveScopedRooms(userId, next as any)
      return next
    })
    setSelectedRoom(newDisplayRoom)
    setShowAddRoom(false)
    setNewRoomName('')
    setNewRoomPurifierModel('')
  }

  const handleDeleteRoom = async (roomId: string) => {
    if (userId) {
      try {
        const supabase = createClient()
        await deleteRoom(supabase, userId, roomId)
      } catch {}
    }
    setRooms((prev) => {
      const filtered = prev.filter((r) => r.id !== roomId)
      if (selectedRoom?.id === roomId) {
        setSelectedRoom(filtered.length > 0 ? filtered[0] : null)
      }
      saveScopedRooms(userId, filtered as any)
      return filtered
    })
  }

  const handleSaveCADRAssessment = async () => {
    if (!userId || !selectedRoom) return

    try {
      const supabase = createClient()
      await saveIndoorAssessment(supabase, userId, {
        room_id: selectedRoom.isCustom ? selectedRoom.id : null,
        indoor_pm25: selectedRoom.aqi,
        estimated_cadr_needed: requiredCADR,
        status_label: selectedRoom.aqi <= 30 ? 'good' : selectedRoom.aqi <= 60 ? 'moderate' : 'poor',
        recommendation_action: `Target ${targetACH} ACH: Operate True HEPA purifier sized for ${requiredCADR} CFM (${requiredCADR_m3h} m³/h).`,
      })
      setCadrSavedNotice(true)
      setTimeout(() => setCadrSavedNotice(false), 3000)
    } catch {}
  }

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newMemberName) return

    const conditionsArray = newMemberConditions ? newMemberConditions.split(',').map((c) => c.trim()) : []
    const hasHighRisk = conditionsArray.some((c) => c.toLowerCase().includes('asthma') || c.toLowerCase().includes('cardio'))
    const newDisplayMember: DisplayMember = {
      id: `local-${Date.now()}`,
      name: newMemberName,
      role: newMemberRole || 'Family Member',
      risk: hasHighRisk ? 'High' : conditionsArray.length > 0 ? 'Moderate' : 'Low',
      conditions: conditionsArray.join(', ') || 'None',
      maskDefault: hasHighRisk ? 'Stay indoors when AQI > 200' : 'N95 on Poor+',
      isCustom: true,
    }

    if (userId) {
      try {
        const supabase = createClient()
        const { member: created } = await createHouseholdMember(supabase, userId, {
          name: newMemberName,
          relationship: newMemberRole || null,
          age_group: newMemberAgeGroup,
          health_vulnerabilities: conditionsArray,
        })
        if (created) {
          newDisplayMember.id = created.id
        }
      } catch {}
    }

    setHouseholdMembers((prev) => [...prev, newDisplayMember])
    setShowAddMember(false)
    setNewMemberName('')
    setNewMemberRole('')
    setNewMemberConditions('')
  }

  const handleDeleteMember = async (memberId: string) => {
    if (userId) {
      try {
        const supabase = createClient()
        await deleteHouseholdMember(supabase, userId, memberId)
      } catch {}
    }
    setHouseholdMembers((prev) => prev.filter((m) => m.id !== memberId))
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b" style={{ borderColor: 'var(--bw-border)' }}>
        <div className="flex items-center gap-2">
          {!isStandalone && (
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg"
              style={{ background: 'var(--bw-primary-muted)', color: 'var(--bw-primary)' }}
            >
              <Home className="h-4 w-4" />
            </span>
          )}
          <div>
            <h2 className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--bw-text)' }}>
              MyHome Indoor Sanctuary &amp; Microclimate
            </h2>
            <p className="text-xs font-semibold text-sky-400 mt-1">
              Configure your home layout and air purifiers to improve indoor air security.
            </p>
            <p className="text-xs mt-0.5" style={{ color: 'var(--bw-text-muted)' }}>
              Room audits, family vulnerability matrix, HEPA purifier CADR sizing and ventilation control.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowAddRoom((s) => !s)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-150 cursor-pointer"
            style={{
              background: 'var(--bw-primary)',
              color: '#FFFFFF',
              boxShadow: '0 0 16px var(--bw-glow)',
            }}
          >
            <Plus className="h-4 w-4" /> Add Room Profile
          </button>
        </div>
      </div>

      {/* Demo Template Notice Banner */}
      {isViewingDemo && (
        <div className="p-3.5 rounded-2xl flex items-center justify-between gap-3 text-xs bg-purple-950/40 border border-purple-500/30 text-purple-200">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-purple-400 shrink-0" />
            <div>
              <strong className="font-semibold block text-purple-300">Illustrative Demo Template Active:</strong>
              These rooms are sample templates for demonstration. They are not your real home measurements and are not saved to your account.
            </div>
          </div>
          <button
            type="button"
            onClick={handleClearDemoTemplate}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-purple-900/60 hover:bg-purple-800 text-purple-100 border border-purple-500/40 cursor-pointer shrink-0 transition-colors"
          >
            Clear Demo Data
          </button>
        </div>
      )}

      {/* Overview Metric Grid */}
      <div className="p-3.5 rounded-2xl flex items-start gap-2.5 text-xs" style={{ background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', color: '#F59E0B' }}>
        <Info className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          <strong className="font-semibold block mb-0.5">Indoor Air Modeling Disclosure:</strong>
          Indoor PM2.5 levels represent theoretical CADR mechanical filtration models (~60% reduction with closed windows and 4 ACH). No hardware IoT air sensors are currently connected to this account.
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          {
            label: 'Estimated Indoor PM2.5',
            value: rooms.length > 0
              ? (selectedRoom ? `${selectedRoom.aqi} µg/m³` : (rooms.some(r => r.hasHepa) ? '~25 µg/m³' : '~75 µg/m³'))
              : 'Not Configured',
            sub: liveOutdoor ? `Infiltration from ${liveOutdoor.stationName}` : 'Mass-balance infiltration model',
            color: rooms.length > 0 ? 'var(--bw-primary)' : '#94A3B8'
          },
          {
            label: 'Protected Rooms',
            value: `${rooms.filter(r => r.hasHepa).length} of ${rooms.length}`,
            sub: rooms.length > 0 ? 'HEPA filtration running' : 'Zero rooms configured',
            color: '#38BDF8'
          },
          {
            label: 'High Vulnerability',
            value: `${householdMembers.filter(m => m.risk === 'High').length} members`,
            sub: householdMembers.length > 0 ? 'Sensitive health action plans' : 'No profiles added',
            color: '#F59E0B'
          },
          {
            label: 'Ventilation Status',
            value: rooms.length > 0 ? 'Closed' : 'Audit Required',
            sub: rooms.length > 0 ? 'Outdoor AQI High' : 'Configure room ventilation',
            color: rooms.length > 0 ? '#EF4444' : '#94A3B8'
          },
        ].map((stat, i) => (
          <div
            key={i}
            className="p-4 rounded-2xl"
            style={{
              background: 'var(--bw-surface-1)',
              border: '1px solid var(--bw-border)',
            }}
          >
            <p className="text-xs font-medium" style={{ color: 'var(--bw-text-muted)' }}>{stat.label}</p>
            <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight" style={{ color: stat.color }}>{stat.value}</p>
            <p className="text-[11px] mt-1" style={{ color: 'var(--bw-text-subtle)' }}>{stat.sub}</p>
          </div>
        ))}
      </div>

      {/* Add Room Inline Card */}
      {showAddRoom && (
        <form onSubmit={handleSaveRoom} className="p-5 rounded-2xl space-y-4" style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-primary)' }}>
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold" style={{ color: 'var(--bw-text)' }}>New Room Sanctuary Profile</h4>
            <button type="button" onClick={() => setShowAddRoom(false)} className="text-neutral-400 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-neutral-400">Room Name</label>
              <input
                type="text"
                required
                value={newRoomName}
                onChange={(e) => setNewRoomName(e.target.value)}
                placeholder="e.g. Master Bedroom, Nursery"
                className="w-full text-xs rounded-xl px-3 py-2 bg-neutral-900 border border-neutral-700 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-neutral-400">Area (sq meters)</label>
              <input
                type="number"
                value={newRoomArea}
                onChange={(e) => setNewRoomArea(e.target.value)}
                className="w-full text-xs rounded-xl px-3 py-2 bg-neutral-900 border border-neutral-700 text-white outline-none"
              />
            </div>
            <div>
              <label className="text-[11px] font-semibold block mb-1 text-neutral-400">Purifier Model (Optional)</label>
              <input
                type="text"
                value={newRoomPurifierModel}
                onChange={(e) => setNewRoomPurifierModel(e.target.value)}
                placeholder="e.g. Coway Airmega, Mi Air 4"
                className="w-full text-xs rounded-xl px-3 py-2 bg-neutral-900 border border-neutral-700 text-white outline-none"
              />
            </div>
          </div>
          <div className="flex items-center justify-between pt-2">
            <label className="flex items-center gap-2 text-xs text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newRoomHasHepa}
                onChange={(e) => setNewRoomHasHepa(e.target.checked)}
                className="accent-[var(--bw-primary)]"
              />
              Equipped with HEPA Purifier
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAddRoom(false)}
                className="px-3 py-1.5 rounded-xl text-xs font-medium text-neutral-400 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-1.5 rounded-xl text-xs font-bold text-white bg-[var(--bw-primary)] hover:opacity-90"
              >
                Save Room Profile
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Room Audit & Household Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Rooms List */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold" style={{ color: 'var(--bw-text)' }}>Room Profiles &amp; Microclimate</h3>
            <span className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>Click room to inspect CADR sizing</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {rooms.length === 0 ? (
              <div
                className="col-span-full p-8 rounded-2xl text-center space-y-3"
                style={{ background: 'var(--bw-surface-1)', border: '1px dashed var(--bw-border)' }}
              >
                <Home className="h-8 w-8 mx-auto text-neutral-500" />
                <h4 className="text-sm font-bold text-slate-200">No Room Profiles Configured</h4>
                <p className="text-xs text-slate-400 max-w-md mx-auto">
                  Add your bedroom, living area, or home office to estimate indoor PM2.5 infiltration and calculate required purifier CADR.
                </p>
                <div className="flex items-center justify-center gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowAddRoom(true)}
                    className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-[var(--bw-primary)] hover:opacity-90 cursor-pointer"
                  >
                    + Add First Room
                  </button>
                  <button
                    type="button"
                    onClick={handleLoadDemoTemplate}
                    className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-300 bg-white/5 hover:bg-white/10 border border-white/10 rounded-xl cursor-pointer"
                  >
                    Load Demo Template
                  </button>
                </div>
              </div>
            ) : (
              rooms.map((room) => {
                const isSelected = selectedRoom?.id === room.id
                return (
                  <div
                    key={room.id}
                    onClick={() => setSelectedRoom(room)}
                    className="p-4 rounded-2xl cursor-pointer transition-all duration-150 relative group"
                    style={{
                      background: isSelected ? 'var(--bw-surface-3)' : 'var(--bw-surface-1)',
                      border: isSelected ? '1.5px solid var(--bw-primary)' : '1px solid var(--bw-border)',
                      boxShadow: isSelected ? '0 0 16px var(--bw-glow)' : 'none',
                    }}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="text-sm font-semibold" style={{ color: 'var(--bw-text)' }}>{room.name}</p>
                        <p className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>{room.size}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {room.isDemo && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/30">
                            Demo
                          </span>
                        )}
                        <span
                          className="text-xs font-bold px-2 py-0.5 rounded-full"
                          style={{
                            background: room.aqi <= 30 ? 'rgba(34, 197, 94, 0.15)' : 'rgba(21, 88, 201, 0.15)',
                            color: room.aqi <= 30 ? '#22C55E' : 'var(--bw-primary)',
                          }}
                        >
                          Est. PM2.5: {room.aqi} µg/m³
                        </span>
                        {room.isCustom && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleDeleteRoom(room.id)
                            }}
                            className="text-neutral-500 hover:text-red-400 p-1 rounded"
                            title="Delete room"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t text-xs flex items-center justify-between" style={{ borderColor: 'var(--bw-border)' }}>
                      <span style={{ color: 'var(--bw-text-muted)' }}>{room.purifier}</span>
                      <span style={{ color: 'var(--bw-text-subtle)' }}>Filter: {room.filterLife}</span>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Interactive HEPA CADR Sizing Tool */}
          <div
            className="p-5 rounded-2xl space-y-4"
            style={{
              background: 'var(--bw-surface-1)',
              border: '1px solid var(--bw-border)',
            }}
          >
            {selectedRoom ? (
              <>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
                    <h3 className="text-sm font-bold" style={{ color: 'var(--bw-text)' }}>
                      HEPA CADR Sizing for &ldquo;{selectedRoom.name}&rdquo;
                    </h3>
                  </div>
                  {userId && (
                    <button
                      type="button"
                      onClick={handleSaveCADRAssessment}
                      className="px-3 py-1 rounded-xl text-xs font-semibold bg-[var(--bw-surface-2)] border border-[var(--bw-border)] hover:border-[var(--bw-primary)] text-neutral-300 hover:text-white transition-all cursor-pointer"
                    >
                      {cadrSavedNotice ? '✓ Saved to Sanctuary DB' : 'Save CADR Audit'}
                    </button>
                  )}
                </div>
                <p className="text-xs" style={{ color: 'var(--bw-text-muted)' }}>
                  Calculate the required Clean Air Delivery Rate (CADR) for 4 to 5 Air Changes per Hour (ACH) during heavy Delhi-NCR smog.
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div>
                    <label className="text-xs font-medium block mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                      Room Floor Area: <span className="font-bold text-[var(--bw-text)]">{roomArea} sq ft</span>
                    </label>
                    <input
                      type="range"
                      min="80"
                      max="600"
                      step="10"
                      value={roomArea}
                      onChange={(e) => setRoomArea(Number(e.target.value))}
                      className="w-full accent-[var(--bw-primary)] cursor-pointer"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-medium block mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                      Air Changes Per Hour (ACH): <span className="font-bold text-[var(--bw-text)]">{targetACH}× / hour</span>
                    </label>
                    <input
                      type="range"
                      min="2"
                      max="6"
                      step="1"
                      value={targetACH}
                      onChange={(e) => setTargetACH(Number(e.target.value))}
                      className="w-full accent-[var(--bw-primary)] cursor-pointer"
                    />
                  </div>
                </div>

                <div className="p-3 rounded-xl flex items-center justify-between" style={{ background: 'var(--bw-surface-2)' }}>
                  <div>
                    <p className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>Recommended Minimum CADR</p>
                    <p className="text-base font-bold" style={{ color: 'var(--bw-primary)' }}>
                      {requiredCADR} CFM <span className="text-xs font-normal" style={{ color: 'var(--bw-text-muted)' }}>({requiredCADR_m3h} m³/hr)</span>
                    </p>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-lg font-medium" style={{ background: 'var(--bw-primary-muted)', color: 'var(--bw-primary)' }}>
                    True HEPA H13
                  </span>
                </div>
              </>
            ) : (
              <div className="text-center py-6 space-y-2">
                <Wind className="h-6 w-6 mx-auto text-neutral-500" />
                <h4 className="text-xs font-bold text-slate-300">No Room Selected</h4>
                <p className="text-[11px] text-slate-400">Add or select a room above to inspect HEPA CADR sizing and air change requirements.</p>
              </div>
            )}
          </div>
        </div>

        {/* Household Member Profiles */}
        <div
          className="p-5 rounded-2xl flex flex-col justify-between"
          style={{
            background: 'var(--bw-surface-1)',
            border: '1px solid var(--bw-border)',
          }}
        >
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-base font-bold" style={{ color: 'var(--bw-text)' }}>Family Health Profiles</h3>
              <span className="text-xs font-mono text-[var(--bw-text-subtle)]">{householdMembers.length} Profiles</span>
            </div>

            {/* Add Member Inline Card */}
            {showAddMember && (
              <form onSubmit={handleSaveMember} className="p-3 rounded-xl mb-3 space-y-2.5 bg-neutral-900 border border-neutral-700">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-white">Add Family Member</span>
                  <button type="button" onClick={() => setShowAddMember(false)} className="text-neutral-400 hover:text-white">
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                <input
                  type="text"
                  required
                  placeholder="Member Name"
                  value={newMemberName}
                  onChange={(e) => setNewMemberName(e.target.value)}
                  className="w-full text-xs rounded-lg px-2.5 py-1.5 bg-neutral-800 border border-neutral-600 text-white outline-none"
                />
                <input
                  type="text"
                  placeholder="Role (e.g. Partner, Parent, Child)"
                  value={newMemberRole}
                  onChange={(e) => setNewMemberRole(e.target.value)}
                  className="w-full text-xs rounded-lg px-2.5 py-1.5 bg-neutral-800 border border-neutral-600 text-white outline-none"
                />
                <input
                  type="text"
                  placeholder="Health Conditions (e.g. Asthma, Dust)"
                  value={newMemberConditions}
                  onChange={(e) => setNewMemberConditions(e.target.value)}
                  className="w-full text-xs rounded-lg px-2.5 py-1.5 bg-neutral-800 border border-neutral-600 text-white outline-none"
                />
                <div className="flex justify-end gap-2 pt-1">
                  <button type="button" onClick={() => setShowAddMember(false)} className="text-[11px] text-neutral-400 hover:text-white">Cancel</button>
                  <button type="submit" className="text-[11px] px-3 py-1 rounded bg-[var(--bw-primary)] text-white font-bold">Save</button>
                </div>
              </form>
            )}

            {householdMembers.length === 0 ? (
              <div className="p-6 rounded-xl text-center space-y-2" style={{ background: 'var(--bw-surface-2)', border: '1px dashed var(--bw-border)' }}>
                <Users className="h-6 w-6 mx-auto text-neutral-500" />
                <p className="text-xs font-bold text-slate-300">No Family Profiles Configured</p>
                <p className="text-[11px] text-slate-400">Add vulnerable family members (children, elderly, asthma) to customize health advisories.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {householdMembers.map((m) => (
                  <div
                    key={m.id}
                    className="p-3 rounded-xl relative group"
                    style={{
                      background: 'var(--bw-surface-2)',
                      border: '1px solid var(--bw-border)',
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>{m.name}</p>
                        <p className="text-[11px]" style={{ color: 'var(--bw-text-subtle)' }}>{m.role} • {m.conditions}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                          style={{
                            background: m.risk === 'High' ? 'rgba(239, 68, 68, 0.15)' : m.risk === 'Moderate' ? 'rgba(245, 158, 11, 0.15)' : 'rgba(34, 197, 94, 0.15)',
                            color: m.risk === 'High' ? '#EF4444' : m.risk === 'Moderate' ? '#F59E0B' : '#22C55E',
                          }}
                        >
                          {m.risk} Risk
                        </span>
                        {m.isCustom && (
                          <button
                            type="button"
                            onClick={() => handleDeleteMember(m.id)}
                            className="text-neutral-500 hover:text-red-400 p-0.5"
                            title="Remove member"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[11px] mt-2 font-mono" style={{ color: 'var(--bw-text-muted)' }}>
                      Advisory: {m.maskDefault}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-4 mt-4 border-t" style={{ borderColor: 'var(--bw-border)' }}>
            <button
              type="button"
              onClick={() => setShowAddMember(true)}
              className="w-full flex items-center justify-center gap-2 py-2 px-3 rounded-xl text-xs font-medium cursor-pointer hover:bg-neutral-800 transition-colors"
              style={{
                background: 'var(--bw-surface-3)',
                color: 'var(--bw-text)',
                border: '1px solid var(--bw-border)',
              }}
            >
              <Users className="h-3.5 w-3.5" /> Add Family Profile
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
