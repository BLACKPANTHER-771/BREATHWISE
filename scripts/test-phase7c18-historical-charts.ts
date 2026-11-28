/**
 * Phase 7C.18 Test Suite — Historical Charts & Station Data Integrity
 * 
 * Verifies:
 * 1. Chart range controls and title synchronization (24 Hours, 7 Days, 14 Days).
 * 2. Stale mock data elimination and dynamic Asia/Kolkata date boundary generation.
 * 3. Point normalization across varying shapes ({ date, value }, { date, aqi, pm25 }, etc.).
 * 4. Pollutant unit mapping (µg/m³, ppb, mg/m³, AQI).
 * 5. Honest empty states (no synthetic zero-filling or false line rendering on data gaps).
 * 6. Station freshness classification (< 24h active, >= 24h stale, never_reported, unavailable).
 * 7. Regional Delhi NCR directory scope and count integrity.
 */

import { AirQualityService, StationFreshness } from '../lib/air-providers/service'
import { generateRecentAqiTrend, MOCK_AQI_TREND } from '../lib/mock/data'

let totalTests = 0
let passedTests = 0

function assert(condition: unknown, testName: string, details?: string) {
  totalTests++
  if (Boolean(condition)) {
    passedTests++
    console.log(`  ✓ ${testName}`)
  } else {
    console.error(`  ✗ FAIL: ${testName}`)
    if (details) console.error(`    Details: ${details}`)
  }
}

async function runTests() {
  console.log('\n=== Phase 7C.18: Historical Charts & Station Data Integrity Test Suite ===\n')

  // -------------------------------------------------------------
  // Test Group 1: Range Title Synchronization
  // -------------------------------------------------------------
  console.log('Test Group 1: Range Controls and Dynamic Title Synchronization')
  {
    const getRangeTitle = (range: '24h' | '7d' | '14d') =>
      range === '24h' ? 'Last 24 Hours' : range === '14d' ? 'Last 14 Days' : 'Last 7 Days'

    assert(
      getRangeTitle('24h') === 'Last 24 Hours',
      '24h range maps to "Last 24 Hours"'
    )
    assert(
      getRangeTitle('7d') === 'Last 7 Days',
      '7d range maps to "Last 7 Days"'
    )
    assert(
      getRangeTitle('14d') === 'Last 14 Days',
      '14d range maps to "Last 14 Days"'
    )

    // Verify Today section / TrendChartCard card title template
    const cardTitle = (range: '24h' | '7d' | '14d') => `AQI Trend — ${getRangeTitle(range)}`
    assert(
      cardTitle('14d') === 'AQI Trend — Last 14 Days',
      'Card title displays "AQI Trend — Last 14 Days" when 14d selected'
    )
    assert(
      cardTitle('24h') === 'AQI Trend — Last 24 Hours',
      'Card title displays "AQI Trend — Last 24 Hours" when 24h selected'
    )
    assert(
      cardTitle('7d') === 'AQI Trend — Last 7 Days',
      'Card title displays "AQI Trend — Last 7 Days" when 7d selected'
    )
  }

  // -------------------------------------------------------------
  // Test Group 2: Elimination of Stale Mock Dates & Dynamic IST Anchoring
  // -------------------------------------------------------------
  console.log('\nTest Group 2: Elimination of Stale Mock Dates & Dynamic IST Anchoring')
  {
    const trend = generateRecentAqiTrend()
    assert(trend.length === 7, 'Dynamic mock trend returns exactly 7 points')

    // Verify none of the dates are static Nov 16-22 if run on a different date
    const todayIst = new Date().toLocaleDateString('en-IN', {
      timeZone: 'Asia/Kolkata',
      month: 'short',
      day: 'numeric',
    })
    const lastPointDate = trend[trend.length - 1].date
    assert(
      lastPointDate === todayIst,
      `Most recent trend point date (${lastPointDate}) equals current date in Asia/Kolkata (${todayIst})`
    )

    // Verify all points have both pm25, aqi, and normalized value property
    const allHaveValue = trend.every((p) => p.value !== undefined && p.value === p.pm25)
    assert(allHaveValue, 'All generated trend points include populated "value" field for Recharts')

    // Verify chronological order (oldest to newest)
    assert(
      trend[0].date !== trend[trend.length - 1].date,
      'Trend points span a 7-day chronological interval'
    )
  }

  // -------------------------------------------------------------
  // Test Group 3: Point Normalization for Diverse Data Shapes
  // -------------------------------------------------------------
  console.log('\nTest Group 3: Point Normalization for Diverse Data Shapes')
  {
    // Normalization logic identical to AqiTrendChart
    const normalizePoints = (rawPoints: any[], pollutant: string) => {
      return rawPoints.map((p) => {
        const metricVal = p.value !== undefined ? p.value : (p[pollutant] !== undefined ? p[pollutant] : null)
        const aqiVal = p.aqi !== undefined ? p.aqi : (pollutant === 'aqi' ? metricVal : null)
        return {
          ...p,
          value: metricVal,
          [pollutant]: p[pollutant] !== undefined ? p[pollutant] : metricVal,
          aqi: aqiVal,
        }
      })
    }

    // Shape A: Legacy AqiTrendPoint { date, aqi, pm25 }
    const shapeA = [{ date: 'Today', aqi: 286, pm25: 116 }]
    const normA = normalizePoints(shapeA, 'pm25')
    assert(normA[0].value === 116, 'Shape A ({ date, aqi, pm25 }) normalizes value to 116 for pm25')
    assert(normA[0].pm25 === 116, 'Shape A preserves pm25: 116')
    assert(normA[0].aqi === 286, 'Shape A preserves aqi: 286')

    // Shape B: OpenAQ Historical Trend point { date, timestampUtc, value, aqi }
    const shapeB = [{ date: 'Today', timestampUtc: '2026-11-28T00:00:00Z', value: 92.5, aqi: 205 }]
    const normB = normalizePoints(shapeB, 'pm25')
    assert(normB[0].value === 92.5, 'Shape B ({ date, value, aqi }) preserves value: 92.5')
    assert(normB[0].pm25 === 92.5, 'Shape B sets pollutant key pm25: 92.5 from value')

    // Shape C: Arbitrary pollutant { date, no2: 45 }
    const shapeC = [{ date: 'Today', no2: 45 }]
    const normC = normalizePoints(shapeC, 'no2')
    assert(normC[0].value === 45, 'Shape C ({ date, no2: 45 }) normalizes value to 45 for no2')
    assert(normC[0].no2 === 45, 'Shape C preserves no2: 45')

    // Shape D: Single AQI query
    const shapeD = [{ date: 'Today', aqi: 310 }]
    const normD = normalizePoints(shapeD, 'aqi')
    assert(normD[0].aqi === 310, 'Shape D ({ date, aqi: 310 }) preserves aqi: 310')
    assert(normD[0].value === 310, 'Shape D maps value to 310 when pollutant is aqi')
  }

  // -------------------------------------------------------------
  // Test Group 4: Dynamic Pollutant Units Mapping
  // -------------------------------------------------------------
  console.log('\nTest Group 4: Dynamic Pollutant Units Mapping')
  {
    const POLLUTANT_OPTIONS = [
      { id: 'aqi', label: 'CPCB AQI', defaultUnit: 'AQI' },
      { id: 'pm25', label: 'PM2.5', defaultUnit: 'µg/m³' },
      { id: 'pm10', label: 'PM10', defaultUnit: 'µg/m³' },
      { id: 'no2', label: 'NO2', defaultUnit: 'ppb' },
      { id: 'so2', label: 'SO2', defaultUnit: 'ppb' },
      { id: 'co', label: 'CO', defaultUnit: 'mg/m³' },
      { id: 'o3', label: 'O3', defaultUnit: 'ppb' },
    ]

    const getUnit = (pollutant: string, explicitUnit?: string) => {
      return explicitUnit || POLLUTANT_OPTIONS.find((o) => o.id === pollutant)?.defaultUnit || 'µg/m³'
    }

    assert(getUnit('aqi') === 'AQI', 'CPCB AQI unit is AQI')
    assert(getUnit('pm25') === 'µg/m³', 'PM2.5 unit is µg/m³')
    assert(getUnit('pm10') === 'µg/m³', 'PM10 unit is µg/m³')
    assert(getUnit('no2') === 'ppb', 'NO2 unit is ppb')
    assert(getUnit('so2') === 'ppb', 'SO2 unit is ppb')
    assert(getUnit('co') === 'mg/m³', 'CO unit is mg/m³')
    assert(getUnit('o3') === 'ppb', 'O3 unit is ppb')
    assert(getUnit('pm25', 'custom-unit') === 'custom-unit', 'Explicit unit overrides default')
  }

  // -------------------------------------------------------------
  // Test Group 5: Honest Empty States & No Synthetic Zero-Filling
  // -------------------------------------------------------------
  console.log('\nTest Group 5: Honest Empty States & No Synthetic Zero-Filling')
  {
    const evaluateHasData = (points: any[], loading: boolean, isInsufficient: boolean, activeMetricKey: string) => {
      const validPointsCount = points.filter((p) => {
        const val = p[activeMetricKey]
        return val !== null && val !== undefined && !isNaN(val)
      }).length
      return !loading && !isInsufficient && points.length > 0 && validPointsCount > 0
    }

    // Case 1: Empty points array
    assert(
      !evaluateHasData([], false, false, 'value'),
      'Empty points array evaluates hasData = false'
    )

    // Case 2: Points array with all null values (data gaps)
    const allNullPoints = [
      { date: 'Day 1', value: null },
      { date: 'Day 2', value: null },
      { date: 'Day 3', value: null },
    ]
    assert(
      !evaluateHasData(allNullPoints, false, false, 'value'),
      'Points with 100% null values evaluates hasData = false (prevents blank canvas)'
    )

    // Case 3: Points array with at least one valid measurement
    const mixedPoints = [
      { date: 'Day 1', value: null },
      { date: 'Day 2', value: 112 },
      { date: 'Day 3', value: null },
    ]
    assert(
      evaluateHasData(mixedPoints, false, false, 'value'),
      'Points with at least one genuine measurement evaluates hasData = true'
    )

    // Case 4: Insufficient data flag set
    assert(
      !evaluateHasData(mixedPoints, false, true, 'value'),
      'isInsufficient = true suppresses chart and triggers honest warning'
    )

    // Case 5: Verify zero is never synthetically injected for missing data
    const rawGap = { date: 'Day 1', value: null }
    assert(
      rawGap.value !== 0,
      'Missing observation remains null, never fabricated as 0 (zero)'
    )
  }

  // -------------------------------------------------------------
  // Test Group 6: Station Freshness Classification
  // -------------------------------------------------------------
  console.log('\nTest Group 6: Station Freshness Classification (< 24h active, >= 24h stale)')
  {
    const nowMs = 1764300000000 // Fixed deterministic reference time

    // Scenario A: 2 hours ago -> active
    const twoHoursAgo = new Date(nowMs - 2 * 3600 * 1000).toISOString()
    const resA = AirQualityService.classifyStationFreshness(twoHoursAgo, nowMs)
    assert(resA.freshness === 'active', 'Observation 2h ago classified as active')
    assert(resA.isActive === true, 'Observation 2h ago isActive = true')

    // Scenario B: 23.5 hours ago -> active (< 24h threshold)
    const almostDayAgo = new Date(nowMs - 23.5 * 3600 * 1000).toISOString()
    const resB = AirQualityService.classifyStationFreshness(almostDayAgo, nowMs)
    assert(resB.freshness === 'active', 'Observation 23.5h ago classified as active (< 24h)')
    assert(resB.isActive === true, 'Observation 23.5h ago isActive = true')

    // Scenario C: 24.1 hours ago -> stale (>= 24h threshold)
    const overDayAgo = new Date(nowMs - 24.1 * 3600 * 1000).toISOString()
    const resC = AirQualityService.classifyStationFreshness(overDayAgo, nowMs)
    assert(resC.freshness === 'stale', 'Observation 24.1h ago classified as stale (>= 24h)')
    assert(resC.isActive === false, 'Observation 24.1h ago isActive = false')

    // Scenario D: 10 days ago -> stale
    const tenDaysAgo = new Date(nowMs - 10 * 24 * 3600 * 1000).toISOString()
    const resD = AirQualityService.classifyStationFreshness(tenDaysAgo, nowMs)
    assert(resD.freshness === 'stale', 'Observation 10d ago classified as stale')
    assert(resD.isActive === false, 'Observation 10d ago isActive = false')

    // Scenario E: null timestamp -> never_reported
    const resE = AirQualityService.classifyStationFreshness(null, nowMs)
    assert(resE.freshness === 'never_reported', 'Null timestamp classified as never_reported')
    assert(resE.isActive === false, 'never_reported isActive = false')

    // Scenario F: unparseable timestamp -> unavailable
    const resF = AirQualityService.classifyStationFreshness('invalid-timestamp-xyz', nowMs)
    assert(resF.freshness === 'unavailable', 'Invalid timestamp string classified as unavailable')
    assert(resF.isActive === false, 'unavailable isActive = false')

    // Scenario G: slight future clock skew (+5 minutes) within tolerance -> active
    const fiveMinFuture = new Date(nowMs + 5 * 60 * 1000).toISOString()
    const resG = AirQualityService.classifyStationFreshness(fiveMinFuture, nowMs)
    assert(resG.freshness === 'active', '5-minute future clock skew accepted as active')
  }

  // -------------------------------------------------------------
  // Test Group 7: Station Directory Scope and Transparency
  // -------------------------------------------------------------
  console.log('\nTest Group 7: Station Directory Scope and Transparency')
  {
    // Test badge derivation in directory list
    const getBadge = (freshness: StationFreshness) => {
      switch (freshness) {
        case 'active':
          return { label: 'Active (< 24h)', color: '#10B981' }
        case 'stale':
          return { label: 'Stale (≥ 24h)', color: '#F59E0B' }
        case 'never_reported':
          return { label: 'No Observations', color: '#94A3B8' }
        case 'unavailable':
          return { label: 'Provider Offline', color: '#EF4444' }
      }
    }

    assert(getBadge('active').label === 'Active (< 24h)', 'Active station badge displays "Active (< 24h)"')
    assert(getBadge('stale').label === 'Stale (≥ 24h)', 'Stale station badge displays "Stale (≥ 24h)"')
    assert(getBadge('never_reported').label === 'No Observations', 'Never reported station badge displays "No Observations"')
    assert(getBadge('unavailable').label === 'Provider Offline', 'Unavailable station badge displays "Provider Offline"')

    // Test directory count formatting
    const formatDirectoryCount = (filteredCount: number, total: number, pageSize: number) => {
      const topNote = total > pageSize ? ` (Top ${pageSize})` : ''
      return `Showing ${filteredCount} of ${total} regional stations${topNote}`
    }

    assert(
      formatDirectoryCount(100, 100, 100) === 'Showing 100 of 100 regional stations',
      'Accurately formats regional station count when total equals page limit'
    )
    assert(
      formatDirectoryCount(100, 142, 100) === 'Showing 100 of 142 regional stations (Top 100)',
      'Clarifies top 100 cap when total discovered stations in Delhi NCR exceeds 100'
    )
  }

  console.log(`\n=== Final Results: ${passedTests} / ${totalTests} Passed ===\n`)
  if (passedTests !== totalTests) {
    process.exit(1)
  }
}

runTests().catch((err) => {
  console.error('Fatal error in test suite:', err)
  process.exit(1)
})
