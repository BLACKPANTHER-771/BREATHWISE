'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Mail, Lock, User, CheckCircle2, AlertCircle, ArrowRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function SignupPage() {
  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [success, setSuccess] = useState(false)

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)

    try {
      const supabase = createClient()
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: {
            display_name: displayName,
          },
          emailRedirectTo: `${window.location.origin}/api/auth/callback?next=/onboarding`,
        },
      })

      if (error) {
        setErrorMsg(error.message)
      } else if (data.session) {
        // Direct session created (e.g. if email confirmation is turned off in project)
        let destination = '/onboarding'
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search)
          const next = params.get('next')
          if (next && next.startsWith('/')) {
            destination = next
          }
        }
        window.location.href = destination
      } else {
        // Confirmation email sent
        setSuccess(true)
      }
    } catch {
      setErrorMsg('An unexpected error occurred during signup.')
    } finally {
      setLoading(false)
    }
  }

  if (success) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bw-bg)' }}>
        <Card className="max-w-md w-full p-8 text-center flex flex-col items-center">
          <div
            className="h-14 w-14 rounded-2xl flex items-center justify-center mb-4"
            style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.25)' }}
          >
            <CheckCircle2 className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-bold mb-2" style={{ color: 'var(--bw-text)' }}>
            Verification Email Sent
          </h2>
          <p className="text-sm leading-relaxed mb-6" style={{ color: 'var(--bw-text-muted)' }}>
            We have sent a confirmation link to <span className="font-semibold" style={{ color: 'var(--bw-text)' }}>{email}</span>.
            Click the link in your inbox to activate your BreatheWise account.
          </p>
          <Link href="/login" className="w-full">
            <Button variant="secondary" className="w-full justify-center">
              Back to Login
            </Button>
          </Link>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bw-bg)' }}>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <div
            className="relative inline-flex h-14 w-14 items-center justify-center rounded-2xl mb-3 overflow-hidden"
            style={{
              background: '#030407',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              boxShadow: '0 0 24px rgba(21, 88, 201, 0.7), 0 0 10px rgba(212, 255, 36, 0.35)',
            }}
          >
            <Image
              src="/images/bioluminescent-flower.jpg"
              alt="BreatheWise Flower Logo"
              fill
              priority
              sizes="56px"
              className="object-cover object-center scale-110"
            />
          </div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--bw-text)' }}>
            Join BreatheWise
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--bw-text-muted)' }}>
            Clean-air intelligence for you and your family
          </p>
        </div>

        <Card className="p-6">
          {errorMsg && (
            <div
              className="flex items-center gap-2 p-3 rounded-xl mb-4 text-xs font-medium"
              style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.25)' }}
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSignup} className="flex flex-col gap-4">
            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--bw-text-muted)' }}>
                Your Name
              </label>
              <div className="relative">
                <User className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--bw-text-subtle)' }} />
                <input
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Manasvi"
                  className="w-full rounded-xl pl-9 pr-3 py-2 text-sm outline-none transition-colors"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                    color: 'var(--bw-text)',
                  }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--bw-text-muted)' }}>
                Email address
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--bw-text-subtle)' }} />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl pl-9 pr-3 py-2 text-sm outline-none transition-colors"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                    color: 'var(--bw-text)',
                  }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--bw-text-muted)' }}>
                Password (minimum 6 characters)
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--bw-text-subtle)' }} />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl pl-9 pr-3 py-2 text-sm outline-none transition-colors"
                  style={{
                    background: 'var(--bw-surface-2)',
                    border: '1px solid var(--bw-border)',
                    color: 'var(--bw-text)',
                  }}
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              className="mt-2 w-full justify-center"
            >
              Create Account <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-6 pt-5 text-center text-xs" style={{ borderTop: '1px solid var(--bw-border)', color: 'var(--bw-text-subtle)' }}>
            Already have an account?{' '}
            <Link href="/login" className="font-semibold hover:underline" style={{ color: 'var(--bw-primary)' }}>
              Sign in
            </Link>
          </div>
        </Card>
      </div>
    </div>
  )
}
