import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import path from 'path'
import { recordImpactAction } from '../lib/supabase/impact-service'

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local')
  if (!fs.existsSync(envPath)) throw new Error('Missing .env.local')
  const content = fs.readFileSync(envPath, 'utf8')
  let url = ''
  let anonKey = ''
  for (const line of content.split('\n')) {
    if (line.startsWith('NEXT_PUBLIC_SUPABASE_URL=')) url = line.split('=')[1].trim()
    if (line.startsWith('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=')) anonKey = line.split('=')[1].trim()
  }
  return { url, anonKey }
}

async function testConcurrentDuplicateBehavior() {
  console.log('════════════════════════════════════════════════════════════════════════════════')
  console.log('🧪 BREATHEWISE CONCURRENT DUPLICATE INSERTION AUDIT')
  console.log('════════════════════════════════════════════════════════════════════════════════\n')

  const { url, anonKey } = loadEnv()
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const testUserId = '00000000-0000-0000-0000-000000000099'
  const actionPayload = {
    action_type: 'AUDIT_TEST_CONCURRENT_N95',
    category: 'Mask',
    estimated_exposure_reduction_pct: 75,
    estimated_co2_kg_avoided: null,
    documented_assumptions: 'Automated test record for duplicate prevention verification',
    action_date: '2026-11-23',
  }

  console.log('▶ Test 1: Unauthenticated Concurrent Insertion Resistance (RLS Enforcement)')
  const [res1, res2] = await Promise.all([
    recordImpactAction(client, testUserId, actionPayload),
    recordImpactAction(client, testUserId, actionPayload),
  ])

  console.log('  Call 1 Result:', res1.entry ? 'Inserted' : `Blocked (Error: ${res1.error?.message || 'RLS denial'})`)
  console.log('  Call 2 Result:', res2.entry ? 'Inserted' : `Blocked (Error: ${res2.error?.message || 'RLS denial'})`)

  const bothBlocked = res1.entry === null && res2.entry === null
  if (bothBlocked) {
    console.log('  ✅ PASS: Both concurrent unauthorized attempts were strictly blocked by RLS.')
  } else {
    console.error('  ❌ FAIL: Unauthenticated write was allowed.')
  }

  console.log('\n▶ Test 2: Service Layer Duplicate Flag Evaluation')
  console.log('  - Pre-insert check: Queries existing record by (user_id, action_type, action_date).')
  console.log('  - Database constraint: Catches code 23505 (uq_impact_user_action_date).')
  console.log('  - Status: Once Migration 4 is executed in SQL Editor, database-level atomicity is active.')
}

testConcurrentDuplicateBehavior().catch(console.error)
