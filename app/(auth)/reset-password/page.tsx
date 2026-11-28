'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock, CheckCircle2, AlertCircle } from 'lucide-react'
import { createClient } from '@/lib/supabase/client'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'

export default function ResetPasswordPage() {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [completed, setCompleted] = useState(false)

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault()
    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match')
      return
    }

    setLoading(true)
    setErrorMsg(null)

    try {
      const supabase = createClient()
      const { error } = await supabase.auth.updateUser({
        password,
      })

      if (error) {
        setErrorMsg(error.message)
      } else {
        setCompleted(true)
        setTimeout(() => {
          router.push('/today')
        }, 2000)
      }
    } catch {
      setErrorMsg('Failed to update password. Link may have expired.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-4" style={{ background: 'var(--bw-bg)' }}>
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--bw-text)' }}>
            Set new password
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--bw-text-muted)' }}>
            Choose a strong password for your BreatheWise account
          </p>
        </div>

        <Card className="p-6">
          {completed ? (
            <div className="text-center py-4 flex flex-col items-center">
              <CheckCircle2 className="h-10 w-10 text-emerald-500 mb-2" />
              <p className="font-semibold text-sm" style={{ color: 'var(--bw-text)' }}>
                Password successfully updated!
              </p>
              <p className="text-xs text-muted-foreground mt-1">Redirecting to dashboard...</p>
            </div>
          ) : (
            <>
              {errorMsg && (
                <div
                  className="flex items-center gap-2 p-3 rounded-xl mb-4 text-xs font-medium"
                  style={{ background: 'rgba(239, 68, 68, 0.1)', color: '#ef4444', border: '1px solid rgba(239, 68, 68, 0.25)' }}
                >
                  <AlertCircle className="h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <form onSubmit={handleUpdate} className="flex flex-col gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--bw-text-muted)' }}>
                    New Password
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

                <div>
                  <label className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--bw-text-muted)' }}>
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4" style={{ color: 'var(--bw-text-subtle)' }} />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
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
                  Save New Password
                </Button>
              </form>
            </>
          )}
        </Card>
      </div>
    </div>
  )
}
