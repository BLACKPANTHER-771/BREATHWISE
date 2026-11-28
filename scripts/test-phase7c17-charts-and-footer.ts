/**
 * Phase 7C.17 Verification Test Suite
 * Date-Synchronized Charts, Historical Data Integrity & Compact Footer
 * 
 * Verifies:
 * 1. Chart range dates are anchored to current date & time in Asia/Kolkata (IST).
 * 2. Multi-sensor matching accommodates OpenAQ naming variations ('pm25', 'pm2.5', 'pm10', 'no2', etc.).
 * 3. Sensor prioritization selects active sensor with the most recent datetimeLast.utc.
 * 4. Stale observations (e.g. from February) outside the requested window are rejected honestly
 *    as insufficient_data with last-reported date clarification, never displayed as current data.
 * 5. Current observations are mapped accurately to the 24h, 7d, and 14d time buckets.
 * 6. Missing intervals are preserved as null data gaps (zero synthetic interpolation or zero-filling).
 * 7. Compact editorial manifesto footer layout eliminates excessive height and padding.
 */

import { AirQualityService } from '../lib/air-providers/service'
import fs from 'fs'
import path from 'path'

let totalTests = 0
let passedTests = 0

function assert(condition: boolean | undefined | null, testName: string, details?: string) {
  totalTests++
  if (condition === true) {
    passedTests++
    console.log(`  ✓ ${testName}`)
  } else {
    console.error(`  ✗ FAIL: ${testName}`)
    if (details) console.error(`    Details: ${details}`)
  }
}

async function runTests() {
  console.log('\n=== Phase 7C.17: Date-Synchronized Charts, Historical Data Integrity & Compact Footer ===\n')

  // -------------------------------------------------------------
  // Test Group 1: Asia/Kolkata Date Anchoring and Timezone Integrity
  // -------------------------------------------------------------
  console.log('Test Group 1: Asia/Kolkata Date Anchoring and Timezone Integrity')
  {
    const now = new Date()
    const todayIst = now.toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
    })

    const service = new AirQualityService()
    
    // Create mock location with active recent sensor
    const mockActiveLocation = {
      id: 235,
      name: 'Anand Vihar, Delhi - DPCC',
      sensors: [
        {
          id: 501,
          parameter: { name: 'pm2.5', units: 'µg/m³' },
          datetimeLast: { utc: now.toISOString() },
        },
      ],
    }

    // Mock OpenAQ client
    const mockOpenAq: any = {
      getLocationById: async () => mockActiveLocation,
      getSensorDailyAggregates: async (_sensorId: number, limit: number) => {
        // Return 3 recent observations up to today
        return [
          {
            value: 125.4,
            period: {
              datetimeTo: {
                utc: now.toISOString(),
                local: now.toISOString(),
              },
            },
          },
          {
            value: 140.2,
            period: {
              datetimeTo: {
                utc: new Date(now.getTime() - 24 * 3600 * 1000).toISOString(),
                local: new Date(now.getTime() - 24 * 3600 * 1000).toISOString(),
              },
            },
          },
        ]
      },
      getSensorHourlyAggregates: async (_sensorId: number, _limit: number) => {
        return [
          {
            value: 110.5,
            period: {
              datetimeTo: {
                utc: now.toISOString(),
                local: now.toISOString(),
              },
            },
          },
        ]
      },
    }

    ;(service as any).openAq = mockOpenAq

    // 7d test
    const res7d = await service.getStationHistoricalTrend(235, '7d', 'pm25')
    assert(res7d.status === 'valid', '7-day trend with recent observations returns status: valid')
    assert(res7d.points.length === 7, '7-day trend generates exactly 7 time-synchronized daily buckets')
    assert(
      res7d.points[res7d.points.length - 1].date === todayIst,
      `Last bucket date (${res7d.points[res7d.points.length - 1].date}) matches current date in IST (${todayIst})`
    )
    assert(
      res7d.points[res7d.points.length - 1].value === 125.4,
      'Today bucket contains genuine observation value (125.4)'
    )
    assert(
      res7d.points[res7d.points.length - 2].value === 140.2,
      'Yesterday bucket contains genuine observation value (140.2)'
    )
    assert(
      res7d.points[0].value === null,
      'Historical day with no observation remains null (honest data gap, no zero-filling)'
    )

    assert(
      res7d.points[res7d.points.length - 1].timestampUtc === now.toISOString(),
      'Observed point preserves exact actual observation timestampUtc'
    )
    assert(
      !res7d.points[res7d.points.length - 1].timestampLocal.includes('(Slot)'),
      'Observed point timestampLocal contains actual observation timestamp'
    )
    assert(
      res7d.points[0].timestampLocal.includes('(Slot)'),
      'Unobserved point indicates slot placeholder rather than false observation time'
    )

    // 14d test
    const res14d = await service.getStationHistoricalTrend(235, '14d', 'pm25')
    assert(res14d.points.length === 14, '14-day trend generates exactly 14 time-synchronized daily buckets')
    assert(
      res14d.points[res14d.points.length - 1].date === todayIst,
      'Last bucket of 14d is anchored to today in IST'
    )

    // 24h test
    const res24h = await service.getStationHistoricalTrend(235, '24h', 'pm25')
    assert(res24h.points.length === 24, '24-hour trend generates exactly 24 hourly buckets')
    assert(
      res24h.points[res24h.points.length - 1].value === 110.5,
      'Current hour bucket contains recent hourly observation (110.5)'
    )
  }

  // -------------------------------------------------------------
  // Test Group 2: OpenAQ Parameter Variations & Sensor Selection
  // -------------------------------------------------------------
  console.log('\nTest Group 2: OpenAQ Parameter Variations & Sensor Selection')
  {
    const now = new Date()
    const service = new AirQualityService()

    // Location with multiple sensors: an older sensor with high ID vs active sensor with recent timestamp
    const mockMultiSensorLocation = {
      id: 300,
      name: 'ITO, Delhi - CPCB',
      sensors: [
        {
          id: 9999, // Defunct/old sensor with high ID
          parameter: { name: 'pm2.5', units: 'µg/m³' },
          datetimeLast: { utc: '2023-01-01T00:00:00Z' },
        },
        {
          id: 4500, // Active sensor with lower ID but latest datetimeLast
          parameter: { name: 'pm2.5', units: 'µg/m³' },
          datetimeLast: { utc: now.toISOString() },
        },
      ],
    }

    let queriedSensorId: number | null = null
    const mockOpenAq: any = {
      getLocationById: async () => mockMultiSensorLocation,
      getSensorDailyAggregates: async (sensorId: number) => {
        queriedSensorId = sensorId
        return [
          {
            value: 95.0,
            period: { datetimeTo: { utc: now.toISOString(), local: now.toISOString() } },
          },
        ]
      },
    }

    ;(service as any).openAq = mockOpenAq

    await service.getStationHistoricalTrend(300, '7d', 'pm25')
    assert(
      queriedSensorId === 4500,
      'Prioritizes sensor with most recent datetimeLast (4500) over inactive sensor with higher id (9999)'
    )
  }

  // -------------------------------------------------------------
  // Test Group 3: Elimination of Stale February Dates
  // -------------------------------------------------------------
  console.log('\nTest Group 3: Elimination of Stale February Dates')
  {
    const service = new AirQualityService()

    // Stale location that last reported in February 2026
    const mockStaleLocation = {
      id: 400,
      name: 'Stale Station, Delhi',
      sensors: [
        {
          id: 1200,
          parameter: { name: 'pm25', units: 'µg/m³' },
          datetimeLast: { utc: '2026-02-24T12:00:00Z' },
        },
      ],
    }

    const mockOpenAq: any = {
      getLocationById: async () => mockStaleLocation,
      getSensorDailyAggregates: async () => {
        // Returns records from February 2026
        return [
          {
            value: 88.0,
            period: {
              datetimeTo: {
                utc: '2026-02-24T12:00:00Z',
                local: '2026-02-24T17:30:00+05:30',
              },
            },
          },
          {
            value: 92.0,
            period: {
              datetimeTo: {
                utc: '2026-02-23T12:00:00Z',
                local: '2026-02-23T17:30:00+05:30',
              },
            },
          },
        ]
      },
    }

    ;(service as any).openAq = mockOpenAq

    const staleRes = await service.getStationHistoricalTrend(400, '14d', 'pm25')
    assert(
      staleRes.status === 'insufficient_data',
      'Stale observations from February are rejected as status: insufficient_data for 14d query'
    )
    assert(
      staleRes.availablePointsCount === 0,
      'availablePointsCount is 0 for stale records outside the requested window'
    )
    assert(
      staleRes.message?.includes('Feb') && staleRes.message?.includes('2026'),
      `Message honestly informs operator of the last reported date: "${staleRes.message}"`
    )
    assert(
      !staleRes.points.some((p) => p.date.includes('Feb')),
      'Zero February date labels leak into current 14-day chart series'
    )
  }

  // -------------------------------------------------------------
  // Test Group 4: Compact Editorial Manifesto Footer Layout
  // -------------------------------------------------------------
  console.log('\nTest Group 4: Compact Editorial Manifesto Footer Layout')
  {
    const pagePath = path.resolve(__dirname, '../app/(dashboard)/page.tsx')
    const pageContent = fs.readFileSync(pagePath, 'utf8')

    // Verify excessive padding classes were replaced
    assert(
      !pageContent.includes('p-8 sm:p-12 md:p-16'),
      'Eliminated excessive padding (p-8 sm:p-12 md:p-16) from manifesto footer'
    )
    assert(
      pageContent.includes('p-5 sm:p-6 md:p-8'),
      'Applied compact padding (p-5 sm:p-6 md:p-8)'
    )

    // Verify typography size reduction
    assert(
      !pageContent.includes('text-2xl sm:text-3xl md:text-4xl leading-tight'),
      'Eliminated oversized headline (text-2xl sm:text-3xl md:text-4xl)'
    )
    assert(
      pageContent.includes('text-lg sm:text-xl md:text-2xl leading-snug'),
      'Applied balanced editorial headline size (text-lg sm:text-xl md:text-2xl leading-snug)'
    )

    // Verify button compactness
    assert(
      pageContent.includes('px-4 py-2 rounded-lg text-xs font-semibold'),
      'Manifesto action buttons styled with compact dimensions'
    )

    // Verify editorial quote text and links preserved
    assert(
      pageContent.includes('Clean air is not a luxury. It is a daily practice.'),
      'Preserved canonical editorial manifesto quote'
    )
    assert(
      pageContent.includes('href="#welcome"') && pageContent.includes('href="#today"'),
      'Preserved navigation links (#welcome and #today)'
    )
  }

  console.log(`\n=== Final Results: ${passedTests} / ${totalTests} Passed ===\n`)
  if (totalTests !== passedTests) {
    process.exit(1)
  }
}

runTests().catch((err) => {
  console.error('Fatal test error:', err)
  process.exit(1)
})
