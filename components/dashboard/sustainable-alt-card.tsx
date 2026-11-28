import { Train, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'

export function SustainableAltCard() {
  return (
    <Card className="flex flex-col gap-3">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Train className="h-4 w-4" style={{ color: 'var(--bw-teal)' }} />
          <CardTitle>Sustainable Alternatives</CardTitle>
        </div>
      </CardHeader>
      <p className="text-sm font-medium leading-snug" style={{ color: 'var(--bw-text)' }}>
        Take metro or public transport for a cleaner commute.
      </p>
      <div
        className="flex items-center gap-2 rounded-xl px-3 py-2"
        style={{ background: 'var(--bw-teal-muted)', border: '1px solid rgba(20,184,166,0.2)' }}
      >
        <span className="font-bold text-sm" style={{ color: 'var(--bw-teal)' }}>CO₂ ↓ 40%</span>
        <span className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>
          estimated vs private vehicle
        </span>
      </div>
      <p className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
        Emission estimates use documented assumptions. Personal exposure outcomes shown separately.
      </p>
      <Link
        href="/my-day#commute"
        className="flex items-center gap-1 text-xs font-medium no-underline transition-all duration-200 mt-auto"
        style={{ color: 'var(--bw-teal)' }}
      >
        Explore options <ArrowRight className="h-3 w-3" />
      </Link>
    </Card>
  )
}
