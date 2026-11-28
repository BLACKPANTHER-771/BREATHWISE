'use client'

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { Check, ArrowRight, ShieldCheck, Home, Activity, Briefcase, Bell, MapPin, Trash2, Navigation } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import {
  fetchUserProfile,
  updateUserProfile,
  fetchUserPreferences,
  updateUserPreferences,
} from '@/lib/supabase/profile'
import type { AgeGroup, BudgetTier } from '@/lib/supabase/types'
import { VERIFIED_INDIA_STATIONS } from '@/lib/air-providers/india-stations'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

const POPULAR_CITIES = [
  'New Delhi',
  'Faridabad',
  'Ghaziabad',
  'Noida',
  'Gurugram',
  'Greater Noida',
]

export default function OnboardingPage() {
  const router = useRouter()
  const [step, setStep] = useState(1)
  const [loading, setLoading] = useState(false)
  const [initialLoading, setInitialLoading] = useState(true)
  const [userId, setUserId] = useState<string | null>(null)

  // Profile state with safe defaults (NO hardcoded Delhi default)
  const [displayName, setDisplayName] = useState('')
  const [ageGroup, setAgeGroup] = useState<AgeGroup>('adult')
  const [primaryCity, setPrimaryCity] = useState('')
  const [locationPermissionStatus, setLocationPermissionStatus] = useState<'idle' | 'locating' | 'granted' | 'denied'>('idle')
  const [commuteMode, setCommuteMode] = useState('metro')
  const [homeAddress, setHomeAddress] = useState('')
  const [commuteDestination, setCommuteDestination] = useState('')
  const [commuteDays, setCommuteDays] = useState('Mon - Fri')
  const [commuteDepartureWindow, setCommuteDepartureWindow] = useState('8:30 AM (approx 45 min)')
  const [budgetTier, setBudgetTier] = useState<BudgetTier>('medium')
  const [healthVulnerabilities, setHealthVulnerabilities] = useState<string[]>([])
  const [customHealthIssue, setCustomHealthIssue] = useState('')
  const [roomArea, setRoomArea] = useState('18')
  const [hasPurifier, setHasPurifier] = useState(false)

  // Preferences state
  const [aqiAlertThreshold, setAqiAlertThreshold] = useState<number>(200)
  const [notifyPush, setNotifyPush] = useState(true)

  // Hydrate from hosted database on mount
  useEffect(() => {
    async function loadUserData() {
      try {
        const supabase = createClient()
        const {
          data: { user },
          error,
        } = await supabase.auth.getUser()

        if (error || !user) {
          router.push('/login?next=/onboarding')
          return
        }

        setUserId(user.id)

        // Parallel fetch profile and preferences
        const [profileRes, prefsRes] = await Promise.all([
          fetchUserProfile(supabase, user.id),
          fetchUserPreferences(supabase, user.id),
        ])

        if (profileRes.profile) {
          const p = profileRes.profile
          if (p.display_name) setDisplayName(p.display_name)
          else if (user.user_metadata?.display_name) setDisplayName(user.user_metadata.display_name)
          if (p.age_group) setAgeGroup(p.age_group)
          if (p.primary_city) setPrimaryCity(p.primary_city)
          if (p.commute_mode) setCommuteMode(p.commute_mode)
          if (p.budget_tier) setBudgetTier(p.budget_tier)
          if (Array.isArray(p.health_vulnerabilities) && p.health_vulnerabilities.length > 0) {
            setHealthVulnerabilities(p.health_vulnerabilities)
          }
        } else if (user.user_metadata?.display_name) {
          setDisplayName(user.user_metadata.display_name)
        }

        if (prefsRes.preferences) {
          const pr = prefsRes.preferences
          if (typeof pr.aqi_alert_threshold === 'number') {
            setAqiAlertThreshold(pr.aqi_alert_threshold)
          }
          if (typeof pr.notify_push === 'boolean') {
            setNotifyPush(pr.notify_push)
          }
        } else if (typeof window !== 'undefined') {
          const savedThresh = localStorage.getItem('bw_aqi_alert_threshold')
          if (savedThresh) {
            const parsed = parseInt(savedThresh, 10)
            if (!isNaN(parsed)) setAqiAlertThreshold(parsed)
          }
        }
      } catch (err) {
        console.error('Error hydrating onboarding profile:', err)
      } finally {
        setInitialLoading(false)
      }
    }

    loadUserData()
  }, [router])

  const toggleVulnerability = (item: string) => {
    setHealthVulnerabilities((prev) =>
      prev.includes(item) ? prev.filter((i) => i !== item) : [...prev, item]
    )
  }

  // Explicit location permission request for primary city detection
  const handleDetectCityWithConsent = () => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setLocationPermissionStatus('denied')
      return
    }
    setLocationPermissionStatus('locating')
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationPermissionStatus('granted')
        const lat = pos.coords.latitude
        const lng = pos.coords.longitude
        // Match against nearest verified station across India
        let closest = VERIFIED_INDIA_STATIONS[0]
        let minDist = Infinity
        for (const st of VERIFIED_INDIA_STATIONS) {
          const d = Math.hypot(lat - st.coordinates.latitude, lng - st.coordinates.longitude)
          if (d < minDist) {
            minDist = d
            closest = st
          }
        }
        if (closest?.city) {
          setPrimaryCity(closest.city)
          if (typeof window !== 'undefined') {
            localStorage.setItem('bw_user_primary_city', closest.city)
          }
        }
      },
      (err) => {
        console.warn('Geolocation permission denied or timed out:', err)
        setLocationPermissionStatus('denied')
      },
      { timeout: 8000 }
    )
  }

  const handleClearCommuteRoutine = () => {
    setHomeAddress('')
    setCommuteDestination('')
    setCommuteDays('Mon - Fri')
    setCommuteDepartureWindow('8:30 AM (approx 45 min)')
    if (typeof window !== 'undefined') {
      localStorage.removeItem('bw_user_address')
      localStorage.removeItem('bw_user_commute_dest')
      localStorage.removeItem('bw_user_commute_days')
      localStorage.removeItem('bw_user_commute_window')
    }
  }

  // Intermediate saving to preserve incomplete onboarding progress
  const saveProgress = async (nextStep: number) => {
    const sanitizedHealthIssue = customHealthIssue.trim().slice(0, 300)
    const commuteScheduleSummary = commuteDestination.trim()
      ? `Dest: ${commuteDestination.trim()} | Days: ${commuteDays.trim()} | Departure: ${commuteDepartureWindow.trim()}`
      : null

    if (typeof window !== 'undefined') {
      if (homeAddress.trim()) {
        localStorage.setItem('bw_user_address', homeAddress.trim())
        localStorage.setItem('bw_user_commute_origin', homeAddress.trim())
      } else {
        localStorage.removeItem('bw_user_address')
        localStorage.removeItem('bw_user_commute_origin')
      }

      if (commuteDestination.trim()) {
        localStorage.setItem('bw_user_commute_dest', commuteDestination.trim())
        localStorage.setItem('bw_user_work_area', commuteDestination.trim())
      } else {
        localStorage.removeItem('bw_user_commute_dest')
        localStorage.removeItem('bw_user_work_area')
      }

      if (commuteDays.trim()) localStorage.setItem('bw_user_commute_days', commuteDays.trim())
      if (commuteDepartureWindow.trim()) localStorage.setItem('bw_user_commute_window', commuteDepartureWindow.trim())
      localStorage.setItem('bw_user_commute_mode', commuteMode)

      if (sanitizedHealthIssue) localStorage.setItem('bw_custom_health_issue', sanitizedHealthIssue)
      else localStorage.removeItem('bw_custom_health_issue')

      if (primaryCity.trim()) localStorage.setItem('bw_user_primary_city', primaryCity.trim())
      localStorage.setItem('bw_aqi_alert_threshold', String(aqiAlertThreshold))
    }

    const allVulnerabilities = sanitizedHealthIssue
      ? Array.from(new Set([...healthVulnerabilities, sanitizedHealthIssue]))
      : healthVulnerabilities

    if (!userId) {
      setStep(nextStep)
      return
    }

    try {
      const supabase = createClient()
      await updateUserProfile(supabase, userId, {
        display_name: displayName || undefined,
        age_group: ageGroup,
        primary_city: primaryCity.trim() || undefined,
        commute_mode: commuteMode,
        typical_schedule: commuteScheduleSummary || undefined,
        budget_tier: budgetTier,
        health_vulnerabilities: allVulnerabilities,
        onboarding_completed: false,
      })
    } catch {
      // Non-blocking: continue step navigation even if background save fails
    }

    setStep(nextStep)
  }

  const handleComplete = async (skipped = false) => {
    setLoading(true)
    const sanitizedHealthIssue = customHealthIssue.trim().slice(0, 300)
    const commuteScheduleSummary = commuteDestination.trim()
      ? `Dest: ${commuteDestination.trim()} | Days: ${commuteDays.trim()} | Departure: ${commuteDepartureWindow.trim()}`
      : null

    if (typeof window !== 'undefined') {
      if (homeAddress.trim()) {
        localStorage.setItem('bw_user_address', homeAddress.trim())
        localStorage.setItem('bw_user_commute_origin', homeAddress.trim())
      } else {
        localStorage.removeItem('bw_user_address')
        localStorage.removeItem('bw_user_commute_origin')
      }

      if (commuteDestination.trim()) {
        localStorage.setItem('bw_user_commute_dest', commuteDestination.trim())
        localStorage.setItem('bw_user_work_area', commuteDestination.trim())
      } else {
        localStorage.removeItem('bw_user_commute_dest')
        localStorage.removeItem('bw_user_work_area')
      }

      if (commuteDays.trim()) localStorage.setItem('bw_user_commute_days', commuteDays.trim())
      if (commuteDepartureWindow.trim()) localStorage.setItem('bw_user_commute_window', commuteDepartureWindow.trim())
      localStorage.setItem('bw_user_commute_mode', commuteMode)

      if (sanitizedHealthIssue) localStorage.setItem('bw_custom_health_issue', sanitizedHealthIssue)
      else localStorage.removeItem('bw_custom_health_issue')

      if (primaryCity.trim()) localStorage.setItem('bw_user_primary_city', primaryCity.trim())
      localStorage.setItem('bw_aqi_alert_threshold', String(aqiAlertThreshold))
    }

    const allVulnerabilities = sanitizedHealthIssue
      ? Array.from(new Set([...healthVulnerabilities, sanitizedHealthIssue]))
      : healthVulnerabilities

    try {
      const supabase = createClient()
      const {
        data: { user },
      } = await supabase.auth.getUser()

      if (user) {
        if (!skipped) {
          // 1. Update extended profile with final onboarding flag
          await updateUserProfile(supabase, user.id, {
            display_name: displayName || undefined,
            age_group: ageGroup,
            primary_city: primaryCity.trim() || undefined,
            commute_mode: commuteMode,
            typical_schedule: commuteScheduleSummary || undefined,
            budget_tier: budgetTier,
            health_vulnerabilities: allVulnerabilities,
            onboarding_completed: true,
          })

          // 2. Persist user preferences
          await updateUserPreferences(supabase, user.id, {
            aqi_alert_threshold: aqiAlertThreshold,
            notify_push: notifyPush,
          })

          // 3. Save primary living room audit if area specified
          await supabase.from('rooms').insert({
            user_id: user.id,
            name: 'Primary Living Room',
            area_sqm: parseFloat(roomArea) || 18,
            has_hepa: hasPurifier,
            has_ac: true,
            ventilation_rating: 'moderate',
          })
        } else {
          // Record skip but mark initialized
          await updateUserProfile(supabase, user.id, {
            onboarding_completed: true,
          })
        }
      }
    } catch (err) {
      console.error('Error completing onboarding:', err)
    } finally {
      setLoading(false)
      router.push('/today')
      router.refresh()
    }
  }

  if (initialLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bw-bg)' }}>
        <div className="flex flex-col items-center gap-3">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-500 border-t-transparent" />
          <p className="text-xs font-medium" style={{ color: 'var(--bw-text-muted)' }}>
            Loading your profile...
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bw-bg)' }}>
      <div className="w-full max-w-xl">
        {/* Progress & Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold"
              style={{ background: 'var(--bw-primary)', color: '#fff' }}
            >
              {step}
            </span>
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--bw-text-muted)' }}>
              Step {step} of 3
            </span>
          </div>
          <button
            onClick={() => handleComplete(true)}
            className="text-xs font-semibold hover:underline cursor-pointer"
            style={{ color: 'var(--bw-text-subtle)' }}
          >
            Skip for now →
          </button>
        </div>

        <Card className="p-6 md:p-8">
          {/* STEP 1: Basic Profile & Routine */}
          {step === 1 && (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="text-xl font-bold" style={{ color: 'var(--bw-text)' }}>
                  Personalize your routine
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--bw-text-muted)' }}>
                  Helps BreatheWise adapt recommendations to your daily schedule and age group.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                  Preferred Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="How should we address you?"
                  className="w-full rounded-xl px-3 py-2 text-sm outline-none"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                    color: 'var(--bw-text)',
                  }}
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold" style={{ color: 'var(--bw-text-muted)' }}>
                    Primary City (Required)
                  </label>
                  <button
                    type="button"
                    onClick={handleDetectCityWithConsent}
                    disabled={locationPermissionStatus === 'locating'}
                    className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--bw-primary)] hover:underline cursor-pointer"
                  >
                    <Navigation className="h-3 w-3" />
                    <span>{locationPermissionStatus === 'locating' ? 'Requesting GPS...' : '📍 Use My Current Location'}</span>
                  </button>
                </div>

                <div className="space-y-2">
                  <input
                    type="text"
                    value={primaryCity}
                    onChange={(e) => setPrimaryCity(e.target.value)}
                    placeholder="Enter your primary city (e.g. Greater Noida, Mumbai, Bengaluru...)"
                    className="w-full rounded-xl px-3 py-2 text-sm outline-none"
                    style={{
                      background: 'var(--bw-surface-2)',
                      border: '1px solid var(--bw-border)',
                      color: 'var(--bw-text)',
                    }}
                  />

                  {locationPermissionStatus === 'denied' && (
                    <p className="text-[11px] text-amber-400">
                      Location permission was not granted. Please select or type your primary city manually.
                    </p>
                  )}
                  {locationPermissionStatus === 'granted' && primaryCity && (
                    <p className="text-[11px] text-emerald-400 flex items-center gap-1">
                      <Check className="h-3 w-3" /> Detected nearby city: <strong>{primaryCity}</strong>
                    </p>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1">
                    {POPULAR_CITIES.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setPrimaryCity(c)}
                        className="py-1.5 px-1 rounded-xl text-xs font-medium transition-all cursor-pointer text-center"
                        style={{
                          background: primaryCity.toLowerCase() === c.toLowerCase() ? 'var(--bw-primary)' : 'var(--bw-surface-2)',
                          color: primaryCity.toLowerCase() === c.toLowerCase() ? '#fff' : 'var(--bw-text)',
                          border: `1px solid ${primaryCity.toLowerCase() === c.toLowerCase() ? 'var(--bw-primary)' : 'var(--bw-border)'}`,
                        }}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                  <p className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                    BreatheWise never silently assigns a default city. You can change your primary city at any time.
                  </p>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2" style={{ color: 'var(--bw-text-muted)' }}>
                  Age Group
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {(['child', 'teen', 'adult', 'senior'] as const).map((ag) => (
                    <button
                      key={ag}
                      type="button"
                      onClick={() => setAgeGroup(ag)}
                      className="py-2 rounded-xl text-xs font-medium capitalize transition-all cursor-pointer"
                      style={{
                        background: ageGroup === ag ? 'var(--bw-primary)' : 'var(--bw-surface-2)',
                        color: ageGroup === ag ? '#fff' : 'var(--bw-text)',
                        border: `1px solid ${ageGroup === ag ? 'var(--bw-primary)' : 'var(--bw-border)'}`,
                      }}
                    >
                      {ag}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2" style={{ color: 'var(--bw-text-muted)' }}>
                  Primary Commute Mode
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'metro', label: 'Metro / Rail' },
                    { id: 'bus', label: 'Public Bus' },
                    { id: 'car', label: 'Personal Vehicle' },
                  ].map((cm) => (
                    <button
                      key={cm.id}
                      type="button"
                      onClick={() => setCommuteMode(cm.id)}
                      className="py-2.5 px-2 rounded-xl text-xs font-medium transition-all cursor-pointer"
                      style={{
                        background: commuteMode === cm.id ? 'var(--bw-primary)' : 'var(--bw-surface-2)',
                        color: commuteMode === cm.id ? '#fff' : 'var(--bw-text)',
                        border: `1px solid ${commuteMode === cm.id ? 'var(--bw-primary)' : 'var(--bw-border)'}`,
                      }}
                    >
                      {cm.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Commute Origin & Routine (Used to trace exposure on Clean-Air Map) */}
              <div className="p-4 rounded-2xl flex flex-col gap-3" style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}>
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-[var(--bw-primary)]" />
                    <span className="text-xs font-bold" style={{ color: 'var(--bw-text)' }}>
                      Work Area Travel &amp; Commute Routine (Optional)
                    </span>
                  </div>
                  {(homeAddress || commuteDestination) && (
                    <button
                      type="button"
                      onClick={handleClearCommuteRoutine}
                      className="text-[11px] text-slate-400 hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3" /> Clear Routine
                    </button>
                  )}
                </div>
                <p className="text-[11px] leading-relaxed" style={{ color: 'var(--bw-text-subtle)' }}>
                  These details help plan future clean-air routes and compare station-based exposure along your regular path. If your work travel commute is far, BreatheWise automatically calculates and displays the less-polluted clean-air route on the map to minimize inhaled pollution exposure. Your routine is stored privately. BreatheWise requires explicit GPS permission for location lookup and never tracks your location or movement continuously or in the background.
                </p>
                <div className="space-y-2">
                  <div>
                    <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                      Home / Neighborhood Origin (Optional)
                    </label>
                    <input
                      type="text"
                      value={homeAddress}
                      onChange={(e) => setHomeAddress(e.target.value)}
                      placeholder="e.g. Sector 62, Noida or Vasant Kunj, Delhi"
                      className="w-full rounded-xl px-3 py-2 text-xs outline-none"
                      style={{
                        background: 'var(--bw-surface-1)',
                        border: '1px solid var(--bw-border)',
                        color: 'var(--bw-text)',
                      }}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                      Work Area / Travel Destination (Optional)
                    </label>
                    <input
                      type="text"
                      value={commuteDestination}
                      onChange={(e) => setCommuteDestination(e.target.value)}
                      placeholder="e.g. Cyber City, Gurugram or Connaught Place, Delhi"
                      className="w-full rounded-xl px-3 py-2 text-xs outline-none"
                      style={{
                        background: 'var(--bw-surface-1)',
                        border: '1px solid var(--bw-border)',
                        color: 'var(--bw-text)',
                      }}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <div>
                      <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                        Usual Commute Days
                      </label>
                      <input
                        type="text"
                        value={commuteDays}
                        onChange={(e) => setCommuteDays(e.target.value)}
                        placeholder="e.g. Mon - Fri"
                        className="w-full rounded-xl px-3 py-1.5 text-xs outline-none"
                        style={{
                          background: 'var(--bw-surface-1)',
                          border: '1px solid var(--bw-border)',
                          color: 'var(--bw-text)',
                        }}
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                        Approx Departure / Duration
                      </label>
                      <input
                        type="text"
                        value={commuteDepartureWindow}
                        onChange={(e) => setCommuteDepartureWindow(e.target.value)}
                        placeholder="e.g. 8:30 AM (45 min)"
                        className="w-full rounded-xl px-3 py-1.5 text-xs outline-none"
                        style={{
                          background: 'var(--bw-surface-1)',
                          border: '1px solid var(--bw-border)',
                          color: 'var(--bw-text)',
                        }}
                      />
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex justify-end pt-3" style={{ borderTop: '1px solid var(--bw-border)' }}>
                <Button variant="primary" onClick={() => saveProgress(2)}>
                  Next Step <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 2: Optional Health & Sensitivities */}
          {step === 2 && (
            <div className="flex flex-col gap-5">
              <div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-semibold mb-2" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#10b981' }}>
                  <ShieldCheck className="h-3 w-3" /> Fully Optional &amp; Protected
                </div>
                <h2 className="text-xl font-bold" style={{ color: 'var(--bw-text)' }}>
                  Health Sensitivities &amp; Vulnerabilities
                </h2>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--bw-text-muted)' }}>
                  Enables stricter cautionary alerts during peak PM2.5 exposure. Never shared or exposed in public logs.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                {[
                  'Asthma',
                  'Bronchitis / COPD',
                  'Dust Allergy',
                  'Cardiovascular condition',
                  'Senior in household',
                  'Infant in household',
                ].map((item) => {
                  const selected = healthVulnerabilities.includes(item)
                  return (
                    <button
                      key={item}
                      type="button"
                      onClick={() => toggleVulnerability(item)}
                      className="p-3 rounded-xl text-xs font-medium flex items-center justify-between text-left transition-all cursor-pointer"
                      style={{
                        background: selected ? 'rgba(16, 185, 129, 0.12)' : 'var(--bw-surface-2)',
                        color: selected ? '#10b981' : 'var(--bw-text)',
                        border: `1px solid ${selected ? 'var(--bw-primary)' : 'var(--bw-border)'}`,
                      }}
                    >
                      <span>{item}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0" />}
                    </button>
                  )
                })}
              </div>

              {/* Custom Health Issue / Allergy Comment Box (Optional) */}
              <div className="p-3.5 rounded-2xl flex flex-col gap-2" style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold" style={{ color: 'var(--bw-text)' }}>
                    Other Health Condition, Respiratory Sensitivity or Allergy (Optional)
                  </label>
                  <span className="text-[10px] font-mono" style={{ color: customHealthIssue.length >= 280 ? '#f59e0b' : 'var(--bw-text-subtle)' }}>
                    {customHealthIssue.length} / 300
                  </span>
                </div>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={customHealthIssue}
                  onChange={(e) => setCustomHealthIssue(e.target.value.slice(0, 300))}
                  placeholder="e.g. Seasonal allergic rhinitis, cold-air bronchospasm, recovering from respiratory illness..."
                  className="w-full rounded-xl px-3 py-2 text-xs outline-none"
                  style={{
                    background: 'var(--bw-surface-1)',
                    border: '1px solid var(--bw-border)',
                    color: 'var(--bw-text)',
                  }}
                />
                <div className="flex items-center justify-between text-[10px] pt-0.5" style={{ color: 'var(--bw-text-subtle)' }}>
                  <p className="max-w-md italic">
                    Medical Disclaimer: BreatheWise provides ambient environmental exposure insights, not clinical diagnoses. Always consult your physician for medical advice.
                  </p>
                  {customHealthIssue && (
                    <button
                      type="button"
                      onClick={() => setCustomHealthIssue('')}
                      className="text-slate-400 hover:text-rose-400 underline cursor-pointer shrink-0 ml-2"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-2" style={{ color: 'var(--bw-text-muted)' }}>
                  Budget Tier for Purifier / Mask Suggestions
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'low', label: 'Budget-conscious' },
                    { id: 'medium', label: 'Standard / Balanced' },
                    { id: 'high', label: 'High Performance' },
                  ].map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBudgetTier(b.id as any)}
                      className="py-2.5 px-2 rounded-xl text-xs font-medium transition-all cursor-pointer text-center"
                      style={{
                        background: budgetTier === b.id ? 'var(--bw-primary)' : 'var(--bw-surface-2)',
                        color: budgetTier === b.id ? '#fff' : 'var(--bw-text)',
                        border: `1px solid ${budgetTier === b.id ? 'var(--bw-primary)' : 'var(--bw-border)'}`,
                      }}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-between pt-3" style={{ borderTop: '1px solid var(--bw-border)' }}>
                <Button variant="secondary" onClick={() => setStep(1)}>
                  Back
                </Button>
                <Button variant="primary" onClick={() => saveProgress(3)}>
                  Next Step <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* STEP 3: Home & Indoor Setup */}
          {step === 3 && (
            <div className="flex flex-col gap-5">
              <div>
                <h2 className="text-xl font-bold" style={{ color: 'var(--bw-text)' }}>
                  Indoor Air Quality &amp; Alert Preferences
                </h2>
                <p className="text-xs mt-1" style={{ color: 'var(--bw-text-muted)' }}>
                  Configure your primary room profile and alert sensitivity thresholds.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1" style={{ color: 'var(--bw-text-muted)' }}>
                  Living Room Area (approx. sq meters)
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="number"
                    value={roomArea}
                    onChange={(e) => setRoomArea(e.target.value)}
                    className="w-32 rounded-xl px-3 py-2 text-sm outline-none"
                    style={{
                      background: 'var(--bw-surface-2)',
                      border: '1px solid var(--bw-border)',
                      color: 'var(--bw-text)',
                    }}
                  />
                  <span className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>
                    m² (~{((parseFloat(roomArea) || 0) * 10.76).toFixed(0)} sq ft)
                  </span>
                </div>
              </div>

              <div
                className="p-4 rounded-xl flex items-center justify-between"
                style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
              >
                <div>
                  <p className="text-xs font-semibold" style={{ color: 'var(--bw-text)' }}>
                    Do you have a HEPA Air Purifier?
                  </p>
                  <p className="text-[10px] mt-0.5" style={{ color: 'var(--bw-text-subtle)' }}>
                    Helps calculate filter maintenance intervals &amp; CADR effectiveness
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setHasPurifier((p) => !p)}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-all"
                  style={{
                    background: hasPurifier ? 'var(--bw-primary)' : 'var(--bw-surface-3)',
                    color: hasPurifier ? '#fff' : 'var(--bw-text-muted)',
                  }}
                >
                  {hasPurifier ? 'Yes' : 'No'}
                </button>
              </div>

              {/* AQI Alert Threshold & Push Preference */}
              <div>
                <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--bw-text-muted)' }}>
                  AQI Spike Alert Threshold
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {[
                    { val: 100, label: '100 (Satisfactory)' },
                    { val: 150, label: '150 (Moderate)' },
                    { val: 200, label: '200 (Poor - Rec)' },
                    { val: 300, label: '300 (Very Poor)' },
                    { val: 400, label: '400 (Severe)' },
                  ].map((item) => (
                    <button
                      key={item.val}
                      type="button"
                      onClick={() => setAqiAlertThreshold(item.val)}
                      className="py-2 px-1 rounded-xl text-xs font-medium transition-all cursor-pointer text-center"
                      style={{
                        background: aqiAlertThreshold === item.val ? 'var(--bw-primary)' : 'var(--bw-surface-2)',
                        color: aqiAlertThreshold === item.val ? '#fff' : 'var(--bw-text)',
                        border: `1px solid ${aqiAlertThreshold === item.val ? 'var(--bw-primary)' : 'var(--bw-border)'}`,
                      }}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-between pt-3" style={{ borderTop: '1px solid var(--bw-border)' }}>
                <Button variant="secondary" onClick={() => setStep(2)}>
                  Back
                </Button>
                <Button
                  variant="primary"
                  loading={loading}
                  onClick={() => handleComplete(false)}
                >
                  Complete &amp; Open Dashboard <Check className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}
        </Card>
      </div>
    </div>
  )
}
