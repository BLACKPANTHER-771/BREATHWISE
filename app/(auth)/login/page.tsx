'use client'

import { useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { Mail, Lock, AlertCircle, ArrowRight } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function LoginPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      })

      if (error) {
        setErrorMsg(error.message)
      } else {
        let destination = '/today'
        if (typeof window !== 'undefined') {
          const params = new URLSearchParams(window.location.search)
          const next = params.get('next')
          if (next && next.startsWith('/')) {
            destination = next
          }
        }
        router.push(destination)
        router.refresh()
      }
    } catch {
      setErrorMsg('An unexpected error occurred. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bw-bg)' }}>
      <div className="w-full max-w-md">
        {/* Brand Header */}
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
            Welcome back to BreatheWise
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--bw-text-muted)' }}>
            Sign in to access your personal clean-air intelligence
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

          <form onSubmit={handleLogin} className="flex flex-col gap-4">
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
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-semibold" style={{ color: 'var(--bw-text-muted)' }}>
                  Password
                </label>
                <Link
                  href="/forgot-password"
                  className="text-xs font-medium hover:underline"
                  style={{ color: 'var(--bw-primary)' }}
                >
                  Forgot password?
                </Link>
              </div>
              <div className="relative">
                <Lock className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--bw-text-subtle)' }} />
                <input
                  type="password"
                  required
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
              Sign In <ArrowRight className="h-4 w-4" />
            </Button>
          </form>

          <div className="mt-6 pt-5 text-center text-xs" style={{ borderTop: '1px solid var(--bw-border)', color: 'var(--bw-text-subtle)' }}>
            Don&apos;t have an account yet?{' '}
            <Link href="/signup" className="font-semibold hover:underline" style={{ color: 'var(--bw-primary)' }}>
              Create an account
            </Link>
          </div>
        </Card>
      </div>
    </div>
  )
}
