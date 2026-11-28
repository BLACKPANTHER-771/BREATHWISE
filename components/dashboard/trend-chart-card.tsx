import { TrendingUp } from 'lucide-react'
import { Card, CardHeader, CardTitle } from '@/components/ui/card'
import { AqiTrendChart, HistoricalTrendResponse, TrendPoint } from '@/components/charts/aqi-trend-chart'

export interface TrendChartCardProps {
  data: TrendPoint[] | HistoricalTrendResponse | null
  range?: '24h' | '7d' | '14d'
  onRangeChange?: (range: '24h' | '7d' | '14d') => void
  pollutant?: string
  onPollutantChange?: (pollutant: string) => void
  availablePollutants?: string[]
  loading?: boolean
  stationName?: string
}

export function TrendChartCard({
  data,
  range = '7d',
  onRangeChange,
  pollutant = 'pm25',
  onPollutantChange,
  availablePollutants,
  loading = false,
  stationName,
}: TrendChartCardProps) {
  const rangeLabel = range === '24h' ? 'Last 24 Hours' : range === '14d' ? 'Last 14 Days' : 'Last 7 Days'

  return (
    <Card className="flex flex-col min-h-[300px]">
      <CardHeader>
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4" style={{ color: 'var(--bw-primary)' }} />
          <CardTitle>AQI Trend — {rangeLabel}</CardTitle>
        </div>
        <span className="text-xs" style={{ color: 'var(--bw-text-subtle)' }}>
          {stationName ? `${stationName.split(',')[0]} · Observed · OpenAQ v3` : 'Observed · OpenAQ v3'}
        </span>
      </CardHeader>
      <div className="flex-1">
        <AqiTrendChart
          data={data}
          range={range}
          onRangeChange={onRangeChange}
          pollutant={pollutant}
          onPollutantChange={onPollutantChange}
          availablePollutants={availablePollutants}
          loading={loading}
        />
      </div>
    </Card>
  )
}
