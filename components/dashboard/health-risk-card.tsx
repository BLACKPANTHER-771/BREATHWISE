import { Heart, ArrowRight } from 'lucide-react'
import Link from 'next/link'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { getAqiInfo, getAqiHealthAdvice } from '@/lib/utils/aqi'

export function HealthRiskCard({ aqi, category }: { aqi: number | null; category?: string }) {
  const info    = getAqiInfo(aqi, category)
  const advice  = getAqiHealthAdvice(info.category)

  const riskLabels: Record<string, string> = {
    good:                'Low Risk',
    satisfactory:        'Very Low Risk',
    moderate:            'Moderate Risk',
    poor:                'High Risk',
    'very-poor':         'Very High Risk',
    severe:              'Hazardous',
    'insufficient-data': 'Data Insufficient',
  }

  return (
    <Card className="flex flex-col gap-3">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Heart className="h-4 w-4" style={{ color: '#F97316' }} />
          <CardTitle>Health Risk</CardTitle>
        </div>
      </CardHeader>
      <div className="flex items-center gap-2">
        <Heart className="h-5 w-5" style={{ color: info.hex }} />
        <span className="font-semibold" style={{ color: info.hex }}>
          {riskLabels[info.category] ?? 'Unknown'}
        </span>
      </div>
      <p className="text-xs leading-relaxed" style={{ color: 'var(--bw-text-muted)' }}>{advice}</p>
      <Link
        href="/my-day"
        className="flex items-center gap-1 text-xs font-medium no-underline transition-all duration-200 mt-auto"
        style={{ color: 'var(--bw-primary)' }}
      >
        Plan your day safely <ArrowRight className="h-3 w-3" />
      </Link>
    </Card>
  )
}
