'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { User, LogIn, LogOut, Settings, CheckCircle2 } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { fetchUserProfile } from '@/lib/supabase/profile'
import type { Profile } from '@/lib/supabase/types'

export function UserNavMenu() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [open, setOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const supabase = createClient()

    const loadProfile = async (u: any) => {
      if (!u) {
        setProfile(null)
        return
      }
      const { profile } = await fetchUserProfile(supabase, u.id)
      setProfile(profile)
    }

    supabase.auth.getUser().then(({ data: { user } }) => {
      setUser(user)
      loadProfile(user)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const u = session?.user ?? null
      setUser(u)
      loadProfile(u)
    })

    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      subscription.unsubscribe()
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const handleSignOut = async () => {
    const supabase = createClient()
    await supabase.auth.signOut()
    setOpen(false)
    setProfile(null)
    router.push('/login')
    router.refresh()
  }

  const effectiveDisplayName = profile?.display_name || user?.user_metadata?.display_name || ''
  const initial = effectiveDisplayName
    ? effectiveDisplayName[0].toUpperCase()
    : user?.email
    ? user.email[0].toUpperCase()
    : 'B'

  return (
    <div className="relative" ref={menuRef}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-label="User Account Menu"
        className="h-9 w-9 rounded-xl overflow-hidden transition-all duration-200 cursor-pointer flex items-center justify-center"
        style={{ border: '2px solid rgba(16,185,129,0.4)' }}
      >
        <div
          className="h-full w-full flex items-center justify-center text-xs font-bold text-white"
          style={{ background: 'linear-gradient(135deg, var(--bw-primary), var(--bw-teal))' }}
        >
          {initial}
        </div>
      </button>

      {open && (
        <div
          className="absolute right-0 mt-2 w-56 rounded-2xl p-2 z-50 shadow-xl"
          style={{
            background: 'var(--bw-surface-1)',
            border: '1px solid var(--bw-border)',
            boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
          }}
        >
          {user ? (
            <div>
              <div className="px-3 py-2 border-b mb-1" style={{ borderColor: 'var(--bw-border)' }}>
                <p className="text-xs font-bold truncate" style={{ color: 'var(--bw-text)' }}>
                  {effectiveDisplayName || 'BreatheWise User'}
                </p>
                <p className="text-[10px] truncate" style={{ color: 'var(--bw-text-subtle)' }}>
                  {user.email}
                </p>
              </div>

              <Link
                href="/onboarding"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-800/40 transition-colors"
                style={{ color: 'var(--bw-text)' }}
              >
                <Settings className="h-3.5 w-3.5" style={{ color: 'var(--bw-primary)' }} />
                <span>Edit Profile &amp; Preferences</span>
              </Link>

              <button
                onClick={handleSignOut}
                className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl text-left cursor-pointer transition-colors"
                style={{ color: '#ef4444' }}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign Out</span>
              </button>
            </div>
          ) : (
            <div>
              <div className="px-3 py-2 border-b mb-1" style={{ borderColor: 'var(--bw-border)' }}>
                <p className="text-xs font-semibold" style={{ color: 'var(--bw-text)' }}>
                  Guest Session
                </p>
                <p className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                  Sign in to save routines &amp; indoor profiles
                </p>
              </div>

              <Link
                href="/login"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-800/40 transition-colors"
                style={{ color: 'var(--bw-text)' }}
              >
                <LogIn className="h-3.5 w-3.5" style={{ color: 'var(--bw-primary)' }} />
                <span>Sign In</span>
              </Link>

              <Link
                href="/signup"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 px-3 py-2 text-xs font-medium rounded-xl hover:bg-neutral-800/40 transition-colors"
                style={{ color: 'var(--bw-primary)' }}
              >
                <User className="h-3.5 w-3.5" />
                <span>Create Account</span>
              </Link>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
