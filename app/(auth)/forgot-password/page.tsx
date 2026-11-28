'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Mail, CheckCircle2, AlertCircle, ArrowLeft } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [submitted, setSubmitted] = useState(false)

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setErrorMsg(null)

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      })

      if (error) {
        setErrorMsg(error.message)
      } else {
        setSubmitted(true)
      }
    } catch {
      setErrorMsg('Failed to send reset link. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (submitted) {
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
            Reset Link Dispatched
          </h2>
          <p className="text-sm leading-relaxed mb-6" style={{ color: 'var(--bw-text-muted)' }}>
            If an account exists for <span className="font-semibold" style={{ color: 'var(--bw-text)' }}>{email}</span>,
            a secure password reset link has been emailed to you.
          </p>
          <Link href="/login" className="w-full">
            <Button variant="secondary" className="w-full justify-center">
              Return to Login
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
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--bw-text)' }}>
            Reset your password
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--bw-text-muted)' }}>
            Enter your email to receive recovery instructions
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

          <form onSubmit={handleReset} className="flex flex-col gap-4">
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

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              className="mt-2 w-full justify-center"
            >
              Send Reset Link
            </Button>
          </form>

          <div className="mt-6 pt-5 text-center text-xs" style={{ borderTop: '1px solid var(--bw-border)' }}>
            <Link href="/login" className="inline-flex items-center gap-1 font-semibold hover:underline" style={{ color: 'var(--bw-primary)' }}>
              <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
            </Link>
          </div>
        </Card>
      </div>
    </div>
  )
}
