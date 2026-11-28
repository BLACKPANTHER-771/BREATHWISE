import { deduplicateLatestReadings, AirQualityService } from '../lib/air-providers/service';
import { calculateCpcbAqi } from '../lib/air-providers/cpcb-aqi';
import { OpenAQRateLimitError } from '../lib/air-providers/openaq/client';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${testName} ${detail ? `(${detail})` : ''}`);
    failed++;
  }
}

async function runPhase6BTests() {
  console.log('════════════════════════════════════════════════════════════════════════════════');
  console.log('🧪 BREATHEWISE PHASE 6B: SENSOR DEDUPLICATION & INGESTION TEST SUITE');
  console.log('════════════════════════════════════════════════════════════════════════════════\n');

  const nowMs = new Date('2026-11-24T12:00:00Z').getTime();

  // Sensor Map mimicking Anand Vihar DPCC location
  const sensorMap = new Map<number, { name: string; unit: string }>([
    // Legacy sensors (2016-2018)
    [380, { name: 'pm25', unit: 'µg/m³' }],
    [381, { name: 'pm25', unit: 'µg/m³' }],
    [382, { name: 'pm10', unit: 'µg/m³' }],
    [383, { name: 'no2', unit: 'µg/m³' }],
    // Current active sensors (2026-11-24)
    [12235605, { name: 'co', unit: 'mg/m³' }],
    [12235606, { name: 'no2', unit: 'µg/m³' }],
    [12235607, { name: 'o3', unit: 'µg/m³' }],
    [12235608, { name: 'so2', unit: 'µg/m³' }],
    [12235609, { name: 'pm25', unit: 'µg/m³' }],
    [12235610, { name: 'pm10', unit: 'µg/m³' }],
  ]);

  console.log('▶ Test 1: Real-World Anand Vihar Sensor Deduplication (Legacy 2018 vs Active 2026)');
  const anandViharLatest: any[] = [
    // 2018 Legacy readings (extreme stale values)
    { sensorsId: 380, value: 17.87, datetime: { utc: '2018-01-23T04:30:00Z', local: '2018-01-23T10:00:00+05:30' } },
    { sensorsId: 381, value: 670.0, datetime: { utc: '2018-02-21T21:15:00Z', local: '2018-02-22T02:45:00+05:30' } },
    { sensorsId: 382, value: 469.0, datetime: { utc: '2018-02-21T21:15:00Z', local: '2018-02-22T02:45:00+05:30' } },
    { sensorsId: 383, value: 8.9, datetime: { utc: '2018-02-21T21:15:00Z', local: '2018-02-22T02:45:00+05:30' } },
    // 2026 Active readings (reported today within 9 hours)
    { sensorsId: 12235609, value: 142.5, datetime: { utc: '2026-11-24T03:15:00Z', local: '2026-11-24T08:45:00+05:30' } },
    { sensorsId: 12235610, value: 210.0, datetime: { utc: '2026-11-24T03:15:00Z', local: '2026-11-24T08:45:00+05:30' } },
    { sensorsId: 12235606, value: 35.2, datetime: { utc: '2026-11-24T03:15:00Z', local: '2026-11-24T08:45:00+05:30' } },
    { sensorsId: 12235608, value: 12.1, datetime: { utc: '2026-11-24T03:15:00Z', local: '2026-11-24T08:45:00+05:30' } },
    { sensorsId: 12235605, value: 1.2, datetime: { utc: '2026-11-24T03:15:00Z', local: '2026-11-24T08:45:00+05:30' } },
    { sensorsId: 12235607, value: 45.0, datetime: { utc: '2026-11-24T03:15:00Z', local: '2026-11-24T08:45:00+05:30' } },
  ];

  const dedupResult = deduplicateLatestReadings(anandViharLatest, sensorMap, { nowMs });

  assert(dedupResult.eligibleReadings.length === 6, 'Exactly 6 eligible criteria pollutants selected', `Got ${dedupResult.eligibleReadings.length}`);
  assert(dedupResult.staleReadings.length === 0, 'No parameters left solely with stale readings in mixed set');

  const pm25Reading = dedupResult.eligibleReadings.find((r) => r.parameter === 'PM25');
  assert(pm25Reading !== undefined, 'PM2.5 reading is present');
  assert(pm25Reading?.sensorId === 12235609, 'Newest active PM2.5 sensor (12235609) selected over legacy (380, 381)');
  assert(pm25Reading?.value === 142.5, 'Active PM2.5 value (142.5 µg/m³) selected instead of legacy 670 µg/m³');

  const pm10Reading = dedupResult.eligibleReadings.find((r) => r.parameter === 'PM10');
  assert(pm10Reading?.sensorId === 12235610, 'Newest active PM10 sensor (12235610) selected over legacy (382)');
  assert(pm10Reading?.value === 210.0, 'Active PM10 value (210 µg/m³) selected instead of legacy 469 µg/m³');

  // Verify CPCB calculation does NOT use legacy readings
  const formattedPollutants = dedupResult.eligibleReadings.map((r) => ({
    name: r.parameter,
    value: r.value,
    unit: r.unit,
  }));
  const cpcb = calculateCpcbAqi(formattedPollutants);
  assert(cpcb.status === 'valid', 'CPCB AQI is valid with active criteria pollutants');
  // At PM2.5 = 142.5, CPCB sub-index is in Very Poor (301-400), NOT Severe 500+ from legacy 670
  assert(cpcb.aqi > 300 && cpcb.aqi <= 400, `CPCB AQI reflects genuine 142.5 µg/m³ PM2.5 (got: ${cpcb.aqi})`);
  assert(cpcb.category === 'very-poor', `AQI Category is Very Poor, not distorted to Severe by legacy sensor`);

  console.log('\n▶ Test 2: 24-Hour Freshness Threshold & Age Categorization');
  const freshObs: any[] = [
    // 2 hours old
    { sensorsId: 12235609, value: 50.0, datetime: { utc: '2026-11-24T10:00:00Z', local: '2026-11-24T15:30:00+05:30' } },
  ];
  const freshResult = deduplicateLatestReadings(freshObs, sensorMap, { nowMs });
  assert(freshResult.eligibleReadings.length === 1, '2-hour-old reading is eligible');
  assert(freshResult.eligibleReadings[0].isEligible === true, 'isEligible flag is true for fresh reading');

  const staleObs: any[] = [
    // 25 hours old
    { sensorsId: 12235609, value: 50.0, datetime: { utc: '2026-11-23T10:00:00Z', local: '2026-11-23T15:30:00+05:30' } },
  ];
  const staleResult = deduplicateLatestReadings(staleObs, sensorMap, { nowMs });
  assert(staleResult.eligibleReadings.length === 0, '25-hour-old reading is excluded from live eligible readings');
  assert(staleResult.staleReadings.length === 1, '25-hour-old reading categorized into staleReadings');
  assert(staleResult.staleReadings[0].isEligible === false, 'isEligible flag is false for stale reading');

  console.log('\n▶ Test 3: Future Timestamp & Clock Skew Resilience');
  const futureExcessive: any[] = [
    // 2 hours in the future
    { sensorsId: 12235609, value: 50.0, datetime: { utc: '2026-11-24T14:00:00Z', local: '2026-11-24T19:30:00+05:30' } },
  ];
  const futureExcessiveResult = deduplicateLatestReadings(futureExcessive, sensorMap, { nowMs });
  assert(futureExcessiveResult.eligibleReadings.length === 0, 'Excessive future-dated reading (+2 hours) rejected');

  const futureClockSkew: any[] = [
    // 5 minutes in future (acceptable clock drift tolerance)
    { sensorsId: 12235609, value: 50.0, datetime: { utc: '2026-11-24T12:05:00Z', local: '2026-11-24T17:35:00+05:30' } },
  ];
  const futureClockSkewResult = deduplicateLatestReadings(futureClockSkew, sensorMap, { nowMs, allowFutureSkewMinutes: 10 });
  assert(futureClockSkewResult.eligibleReadings.length === 1, 'Minor clock skew (+5 min) tolerated within 10-minute window');

  console.log('\n▶ Test 4: Corrupt, NaN, and Negative Measurement Defense');
  const corruptReadings: any[] = [
    { sensorsId: 12235609, value: NaN, datetime: { utc: '2026-11-24T11:00:00Z' } },
    { sensorsId: 12235610, value: -999, datetime: { utc: '2026-11-24T11:00:00Z' } },
    { sensorsId: 12235606, value: null, datetime: { utc: '2026-11-24T11:00:00Z' } },
    { sensorsId: 12235608, value: undefined, datetime: { utc: '2026-11-24T11:00:00Z' } },
    { sensorsId: 12235605, value: 1.5, datetime: { utc: 'invalid-date' } },
    { sensorsId: 99999999, value: 25.0, datetime: { utc: '2026-11-24T11:00:00Z' } }, // unknown sensor
  ];
  const corruptResult = deduplicateLatestReadings(corruptReadings, sensorMap, { nowMs });
  assert(corruptResult.eligibleReadings.length === 0, 'All corrupt, NaN, negative, invalid date, and unmapped sensors rejected');

  console.log('\n▶ Test 5: Station Freshness Classification Engine');
  const activeClass = AirQualityService.classifyStationFreshness('2026-11-24T11:00:00Z', nowMs);
  assert(activeClass.freshness === 'active' && activeClass.isActive === true, '1-hour-old station classified as active');

  const staleClass = AirQualityService.classifyStationFreshness('2026-11-22T10:00:00Z', nowMs);
  assert(staleClass.freshness === 'stale' && staleClass.isActive === false, '48-hour-old station classified as stale');

  const neverReportedClass = AirQualityService.classifyStationFreshness(null, nowMs);
  assert(neverReportedClass.freshness === 'never_reported' && neverReportedClass.isActive === false, 'Null timestamp classified as never_reported');

  const invalidClass = AirQualityService.classifyStationFreshness('not-a-timestamp', nowMs);
  assert(invalidClass.freshness === 'unavailable' && invalidClass.isActive === false, 'Invalid string classified as unavailable');

  console.log('\n▶ Test 6: Incomplete Criteria Pollutants & Zero Fabrication Defense');
  // Only PM2.5 provided; CPCB requires at least 3 criteria pollutants
  const incompletePollutants = [{ name: 'PM25', value: 85.0, unit: 'µg/m³' }];
  const incompleteCpcb = calculateCpcbAqi(incompletePollutants);
  assert(incompleteCpcb.status === 'insufficient_data', 'Single pollutant correctly reports status: insufficient_data');
  assert(incompleteCpcb.reason?.includes('at least 3 pollutants'), 'Reason notes minimum 3-pollutant CPCB requirement');
  // Ensure missing pollutants are NOT fabricated as 0
  const subIndices = incompleteCpcb.subIndices;
  assert(!subIndices.some((s) => s.pollutant === 'PM10' && s.concentration === 0), 'PM10 is NOT fabricated as 0');
  assert(!subIndices.some((s) => s.pollutant === 'NO2' && s.concentration === 0), 'NO2 is NOT fabricated as 0');

  console.log('\n▶ Test 7: Rate-Limit Error Handling');
  const rateLimitErr = new OpenAQRateLimitError('Test rate limit');
  assert(rateLimitErr instanceof Error, 'OpenAQRateLimitError is an instance of Error');
  assert(rateLimitErr.name === 'OpenAQRateLimitError', 'Error name is OpenAQRateLimitError');

  console.log('\n════════════════════════════════════════════════════════════════════════════════');
  console.log(`📊 PHASE 6B VERIFICATION: ${passed} PASSED, ${failed} FAILED`);
  console.log('════════════════════════════════════════════════════════════════════════════════');

  if (failed > 0) {
    process.exit(1);
  }
}

runPhase6BTests().catch((e) => {
  console.error('Fatal test error in Phase 6B suite:', e);
  process.exit(1);
});
