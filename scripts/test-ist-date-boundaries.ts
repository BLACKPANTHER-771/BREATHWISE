import { getIndiaCalendarDate } from '../lib/supabase/impact-service'

function runDateBoundaryTests() {
  console.log('════════════════════════════════════════════════════════════════════════════════')
  console.log('🧪 BREATHEWISE IST CALENDAR-DATE BOUNDARY TEST SUITE')
  console.log('════════════════════════════════════════════════════════════════════════════════\n')

  let passed = 0
  let failed = 0

  const assert = (condition: boolean, title: string, detail?: string) => {
    if (condition) {
      console.log(`  ✅ PASS: ${title}`)
      passed++
    } else {
      console.error(`  ❌ FAIL: ${title} ${detail ? `(${detail})` : ''}`)
      failed++
    }
  }

  // 1. Boundary: 00:15 IST (15 minutes past midnight in Delhi)
  // UTC timestamp: 2026-11-23T18:45:00.000Z
  const t_00_15_ist = new Date('2026-11-23T18:45:00.000Z')
  const date_00_15 = getIndiaCalendarDate(t_00_15_ist)
  assert(
    date_00_15 === '2026-11-24',
    `00:15 IST yields correct Indian date (2026-11-24), despite UTC being 2026-11-23 (got: ${date_00_15})`
  )

  // 2. Boundary: 05:29 IST (1 minute before UTC midnight)
  // UTC timestamp: 2026-11-23T23:59:00.000Z
  const t_05_29_ist = new Date('2026-11-23T23:59:00.000Z')
  const date_05_29 = getIndiaCalendarDate(t_05_29_ist)
  assert(
    date_05_29 === '2026-11-24',
    `05:29 IST yields correct Indian date (2026-11-24), despite UTC still being 2026-11-23 (got: ${date_05_29})`
  )

  // 3. Boundary: 05:30 IST (Exact UTC midnight)
  // UTC timestamp: 2026-11-24T00:00:00.000Z
  const t_05_30_ist = new Date('2026-11-24T00:00:00.000Z')
  const date_05_30 = getIndiaCalendarDate(t_05_30_ist)
  assert(
    date_05_30 === '2026-11-24',
    `05:30 IST aligns both UTC and IST on 2026-11-24 (got: ${date_05_30})`
  )

  // 4. Boundary: 23:59 IST (1 minute before midnight in Delhi)
  // UTC timestamp: 2026-11-24T18:29:00.000Z
  const t_23_59_ist = new Date('2026-11-24T18:29:00.000Z')
  const date_23_59 = getIndiaCalendarDate(t_23_59_ist)
  assert(
    date_23_59 === '2026-11-24',
    `23:59 IST preserves the closing day date (2026-11-24) (got: ${date_23_59})`
  )

  // 5. Boundary: 00:01 IST the following day (1 minute past midnight in Delhi)
  // UTC timestamp: 2026-11-24T18:31:00.000Z
  const t_00_01_ist = new Date('2026-11-24T18:31:00.000Z')
  const date_00_01 = getIndiaCalendarDate(t_00_01_ist)
  assert(
    date_00_01 === '2026-11-25',
    `00:01 IST crosses midnight boundary cleanly to 2026-11-25 while UTC is still 2026-11-24 (got: ${date_00_01})`
  )

  // 6. Contrast with naive toISOString().split('T')[0]
  const naiveDateAt0015 = t_00_15_ist.toISOString().split('T')[0]
  assert(
    naiveDateAt0015 === '2026-11-23' && date_00_15 === '2026-11-24',
    'Demonstrated: Naive toISOString() yields wrong UTC date (2026-11-23), getIndiaCalendarDate() corrects to IST (2026-11-24)'
  )

  console.log('\n════════════════════════════════════════════════════════════════════════════════')
  console.log(`📊 IST DATE BOUNDARY VERIFICATION: ${passed} PASSED, ${failed} FAILED`)
  console.log('════════════════════════════════════════════════════════════════════════════════\n')

  if (failed > 0) process.exit(1)
}

runDateBoundaryTests()
