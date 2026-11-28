import { Map, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'

export function PollutionMapCard() {
  return (
    <Card className="flex flex-col gap-3">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Map className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
          <CardTitle>Pollution Map</CardTitle>
        </div>
        <Link
          href="/air"
          className="text-xs font-medium flex items-center gap-1 no-underline transition-colors"
          style={{ color: 'var(--bw-primary)' }}
        >
          View Map <ArrowRight className="h-3 w-3" />
        </Link>
      </CardHeader>

      <div
        className="relative h-[140px] rounded-xl overflow-hidden"
        style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
      >
        {/* Heat-map blobs */}
        <div className="absolute inset-0 opacity-50">
          {[
            { top: '10%', left: '20%', w: 70, h: 70, color: '#F97316' },
            { top: '30%', left: '45%', w: 80, h: 50, color: '#F59E0B' },
            { top: '55%', left: '65%', w: 55, h: 50, color: '#10B981' },
          ].map((b, i) => (
            <div
              key={i}
              className="absolute rounded-full blur-2xl"
              style={{ top: b.top, left: b.left, width: b.w, height: b.h, background: b.color }}
            />
          ))}
        </div>

        {/* Pin */}
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="flex flex-col items-center gap-1">
            <div
              className="rounded-full text-white text-[10px] font-bold px-2 py-0.5"
              style={{ background: 'var(--bw-primary)', boxShadow: '0 0 12px var(--bw-glow)' }}
            >
              Delhi · 286
            </div>
            <div className="h-3 w-0.5 rounded-full" style={{ background: 'var(--bw-primary)' }} />
            <div className="h-2 w-2 rounded-full" style={{ background: 'var(--bw-primary)' }} />
          </div>
        </div>

        {/* Legend */}
        <div
          className="absolute bottom-2 left-2 flex items-center gap-2 rounded-lg px-2 py-1"
          style={{ background: 'rgba(var(--bw-surface-1), 0.85)', backdropFilter: 'blur(4px)',
            backgroundColor: 'var(--bw-surface-1)', opacity: 0.9 }}
        >
          {[
            ['Good', '#10B981'], ['Mod', '#F59E0B'], ['Poor', '#F97316'], ['Severe', '#991B1B'],
          ].map(([label, color]) => (
            <div key={label} className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ background: color }} />
              <span className="text-[9px]" style={{ color: 'var(--bw-text-subtle)' }}>{label}</span>
            </div>
          ))}
        </div>

        <p className="absolute bottom-2 right-2 text-[9px] rounded px-1" style={{ color: 'var(--bw-text-subtle)' }}>
          Interactive map in Phase 3
        </p>
      </div>
    </Card>
  )
}
