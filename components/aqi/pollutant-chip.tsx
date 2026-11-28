import type { PollutantReading } from '@/lib/types'

interface PollutantChipProps {
  pollutant: PollutantReading
}

export function PollutantChip({ pollutant }: PollutantChipProps) {
  return (
    <div className="flex flex-col">
      <span className="text-base font-semibold leading-none" style={{ color: 'var(--bw-text)' }}>
        {pollutant.value}
        <span className="text-xs font-normal ml-1" style={{ color: 'var(--bw-text-subtle)' }}>
          {pollutant.unit}
        </span>
      </span>
      <span className="text-xs mt-0.5" style={{ color: 'var(--bw-text-subtle)' }}>
        {pollutant.name}
      </span>
    </div>
  )
}
