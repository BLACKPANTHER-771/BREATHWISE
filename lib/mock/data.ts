import type { AqiReading, AqiTrendPoint, Recommendation } from '@/lib/types'

export const MOCK_AQI_READING: AqiReading = {
  aqi:          286,
  category:     'poor',
  location:     'Delhi, India',
  stationName:  'Anand Vihar, Delhi - DPCC',
  stationId:    'openaq-in-anand-vihar',
  coordinates:  { lat: 28.6469, lng: 77.3164 },
  pollutants: [
    { name: 'PM2.5', value: 116, unit: 'µg/m³' },
    { name: 'PM10',  value: 192, unit: 'µg/m³' },
    { name: 'NO₂',   value: 42,  unit: 'µg/m³' },
  ],
  observedAt:  new Date(Date.now() - 8 * 60000).toISOString(),
  fetchedAt:   new Date(Date.now() - 2 * 60000).toISOString(),
  source:      'OpenAQ v3',
  dataLabel:   'observed',
}

export function generateRecentAqiTrend(): (AqiTrendPoint & { value: number })[] {
  const baseValues = [
    { aqi: 241, pm25: 98 },
    { aqi: 318, pm25: 134 },
    { aqi: 302, pm25: 127 },
    { aqi: 275, pm25: 112 },
    { aqi: 258, pm25: 104 },
    { aqi: 290, pm25: 119 },
    { aqi: 286, pm25: 116 },
  ]
  const now = new Date()
  return baseValues.map((item, idx) => {
    const daysAgo = 6 - idx
    const d = new Date(now.getTime() - daysAgo * 24 * 3600 * 1000)
    const dateStr = d.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
    })
    return {
      date: dateStr,
      aqi: item.aqi,
      pm25: item.pm25,
      value: item.pm25,
    }
  })
}

export const MOCK_AQI_TREND: (AqiTrendPoint & { value: number })[] = generateRecentAqiTrend()

export const MOCK_RECOMMENDATIONS: Recommendation[] = [
  {
    id: 'rec-001',
    title: 'Move morning workout indoors',
    description: 'PM2.5 is at 116 µg/m³ — 7.7× the WHO 24-hour guideline. Outdoor exercise significantly increases inhalation of fine particles.',
    category: 'outdoor-activity',
    priority: 'high',
    evidence: 'WHO Air Quality Guidelines 2021; ICMR respiratory exposure research.',
    caveats: 'If indoor air quality is also poor, improve ventilation or use a HEPA purifier first.',
    feedback: null,
  },
  {
    id: 'rec-002',
    title: 'Take metro or bus for your commute',
    description: 'Switching from private vehicles reduces your personal PM2.5 exposure by up to 35% and lowers congestion.',
    category: 'commute',
    priority: 'medium',
    evidence: 'Delhi Metro ridership data; TERI urban commute exposure study.',
    caveats: 'Feasibility depends on your route. Use the Commute Planner for route-specific options.',
    feedback: null,
  },
  {
    id: 'rec-003',
    title: 'Keep windows closed between 7–11 AM',
    description: 'Vehicle emission peaks occur during morning rush. Closing windows prevents infiltration of outdoor pollutants.',
    category: 'indoor-air',
    priority: 'medium',
    evidence: 'SAFAR India daily pollution pattern data.',
    caveats: 'Resume ventilation after 1 PM when pollution levels typically ease.',
    feedback: null,
  },
]

export const MOCK_INDOOR = {
  pm25:        12,
  category:    'good' as const,
  tip:         'Keep windows closed during peak pollution hours (7–11 AM).',
  purifierOn:  true,
}

export const MOCK_IMPACT = {
  exposureReductionPct: 18,
  actionsAccepted:      14,
  actionsTotal:         19,
  weeklyTrend:          [8, 12, 7, 15, 11, 14, 18],
}

export const MOCK_COMMUNITY = {
  zone:     'Rohini Zone',
  aqi:      278,
  members:  142,
  alerts:   2,
}
