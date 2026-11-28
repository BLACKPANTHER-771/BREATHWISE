import { Users, ArrowRight, ShieldCheck, MapPin } from 'lucide-react'
import Link from 'next/link'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { AQI_INFO, getAqiCategory, formatAqiDisplay } from '@/lib/utils/aqi'

export function CommunityCard({ zone, aqi, members, alerts, category }: {
  zone: string; aqi: number | null; members: number; alerts: number; category?: string
}) {
  const cat = getAqiCategory(aqi, category)
  const info = AQI_INFO[cat]
  const displayVal = formatAqiDisplay(aqi, cat)

  return (
    <Card className="flex flex-col gap-3">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
            <CardTitle>Regional Airshed Cohort</CardTitle>
          </div>
          <span
            className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
            style={{
              color: '#00F0FF',
              background: 'rgba(0, 240, 255, 0.1)',
              borderColor: 'rgba(0, 240, 255, 0.25)',
            }}
          >
            Delhi NCR Network
          </span>
        </div>
      </CardHeader>
      <div>
        <p className="text-sm font-semibold truncate" style={{ color: 'var(--bw-text)' }}>{zone}</p>
        <div className="flex items-baseline gap-2 mt-1">
          <span className="text-2xl font-bold" style={{ color: info.hex }}>{displayVal}</span>
          <span className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>AQI · {info.label}</span>
        </div>
      </div>

      <div
        className="p-2.5 rounded-xl flex items-center justify-between text-xs"
        style={{ background: 'var(--bw-surface-2)', border: '1px solid var(--bw-border)' }}
      >
        <span className="text-slate-400">Airshed Threshold:</span>
        <span className={`font-semibold ${alerts > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
          {alerts > 0 ? `${alerts} Active Station Alert (AQI > 200)` : 'Nominal Airshed Baseline'}
        </span>
      </div>

      <p className="text-[11px]" style={{ color: 'var(--bw-text-subtle)' }}>
        Regional public air stations across Delhi National Capital Region.
      </p>

      <Link
        href="/air"
        className="flex items-center gap-1 text-xs font-medium no-underline transition-all duration-200 mt-auto pt-2 border-t border-white/5"
        style={{ color: 'var(--bw-primary)' }}
      >
        <span>Explore regional station directory</span>
        <ArrowRight className="h-3 w-3" />
      </Link>
    </Card>
  )
}
