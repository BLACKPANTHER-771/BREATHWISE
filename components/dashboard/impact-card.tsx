import { Leaf, ArrowRight, ShieldCheck, Info } from 'lucide-react'
import Link from 'next/link'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'

export interface ImpactCardProps {
  exposureReductionPct: number
  actionsAccepted: number
  actionsTotal: number
  weeklyTrend: number[]
  isPersonalRecord?: boolean
  emptyState?: boolean
}

export function ImpactCard({
  exposureReductionPct,
  actionsAccepted,
  actionsTotal,
  weeklyTrend,
  isPersonalRecord = false,
  emptyState = false,
}: ImpactCardProps) {
  const max = Math.max(...weeklyTrend, 1)

  return (
    <Card className="flex flex-col gap-4">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Leaf className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
            <CardTitle>Personal Impact Ledger</CardTitle>
          </div>
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
            style={{
              color: isPersonalRecord ? '#10B981' : '#94A3B8',
              background: isPersonalRecord ? 'rgba(16,185,129,0.1)' : 'rgba(148,163,184,0.1)',
              borderColor: isPersonalRecord ? 'rgba(16,185,129,0.3)' : 'rgba(148,163,184,0.25)',
            }}
          >
            {isPersonalRecord ? 'Documented Actions' : 'Getting Started'}
          </span>
        </div>
      </CardHeader>

      {emptyState || actionsAccepted === 0 ? (
        <div
          className="p-4 rounded-xl flex flex-col items-center justify-center text-center gap-2 my-auto"
          style={{ background: 'var(--bw-surface-2)', border: '1px dashed var(--bw-border)' }}
        >
          <ShieldCheck className="h-6 w-6 text-emerald-400 opacity-80" />
          <p className="text-xs font-semibold text-slate-200">No actions logged yet</p>
          <p className="text-[11px] text-slate-400 max-w-xs">
            Log your daily clean-air commute, N95 mask usage, or HEPA filtration actions to track verified exposure reduction.
          </p>
        </div>
      ) : (
        <>
          <div className="flex items-end gap-2">
            <span className="text-4xl font-bold leading-none" style={{ color: 'var(--bw-primary)' }}>
              -{exposureReductionPct}%
            </span>
            <div className="mb-1">
              <p className="text-xs font-semibold" style={{ color: 'var(--bw-text)' }}>Exposure Reduction</p>
              <p className="text-[10px]" style={{ color: 'var(--bw-text-subtle)' }}>
                {isPersonalRecord ? 'Derived from personal ledger' : 'Estimated template'} · {actionsAccepted}/{actionsTotal} actions
              </p>
            </div>
          </div>

          <div className="flex items-end gap-1 h-10">
            {weeklyTrend.map((val, i) => (
              <div
                key={i}
                className="flex-1 rounded-sm transition-all duration-500"
                style={{
                  height: `${(val / max) * 100}%`,
                  background: 'var(--bw-primary)',
                  opacity: i === weeklyTrend.length - 1 ? 1 : 0.4,
                }}
              />
            ))}
          </div>
          <p className="text-[10px] -mt-2" style={{ color: 'var(--bw-text-subtle)' }}>
            Last 7 days · Documented personal actions
          </p>
        </>
      )}

      <Link
        href="/impact"
        className="flex items-center gap-1 text-xs font-medium no-underline transition-all duration-200 mt-auto pt-2 border-t border-white/5"
        style={{ color: 'var(--bw-primary)' }}
      >
        <span>{actionsAccepted === 0 ? 'Log your first action' : 'View full impact ledger'}</span>
        <ArrowRight className="h-3 w-3" />
      </Link>
    </Card>
  )
}
