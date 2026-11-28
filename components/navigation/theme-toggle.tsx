"use client"
import { useTheme } from 'next-themes'
import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'

export function ThemeToggle({ className }: { className?: string }) {
  const { theme, setTheme } = useTheme()
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])

  if (!mounted) return (
    <div
      className={cn('h-9 w-9 rounded-xl', className)}
      style={{ background: 'var(--bw-surface-2)' }}
    />
  )

  const isDark = theme === 'dark'
  return (
    <button
      onClick={() => setTheme(isDark ? 'light' : 'dark')}
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      className={cn(
        'relative h-9 w-9 rounded-xl flex items-center justify-center',
        'transition-all duration-200 cursor-pointer',
        className,
      )}
      style={{
        background: 'var(--bw-surface-2)',
        border: '1px solid var(--bw-border)',
        color: 'var(--bw-text-muted)',
      }}
    >
      <Sun  className={cn('h-4 w-4 absolute transition-all duration-300',
        isDark  ? 'opacity-0 rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100')} />
      <Moon className={cn('h-4 w-4 absolute transition-all duration-300',
        !isDark ? 'opacity-0 -rotate-90 scale-50' : 'opacity-100 rotate-0 scale-100')} />
    </button>
  )
}
