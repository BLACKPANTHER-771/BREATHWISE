import { createClient } from '@supabase/supabase-js'
import fs from 'fs'
import path from 'path'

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

async function auditStage3CHosted() {
  const { url, anonKey } = loadEnv()
  console.log('=== Stage 3C Hosted Migration & Catalog Audit ===\n')
  console.log('Target URL:', url)
  console.log('Anon Key Present:', Boolean(anonKey))

  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1. Try querying pg_indexes or information_schema via PostgREST
  console.log('\n--- Checking Catalog Visibility via PostgREST ---')
  const resIndexes = await fetch(`${url}/rest/v1/rpc/`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
  })
  console.log('RPC endpoint response status:', resIndexes.status)

  // 2. Check if open schema query is possible
  const resPgIndexes = await fetch(`${url}/rest/v1/pg_indexes?select=*`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
  })
  console.log('pg_indexes REST query status:', resPgIndexes.status)
  if (resPgIndexes.ok) {
    const data = await resPgIndexes.json()
    console.log('pg_indexes data:', data)
  }

  // 3. Check public.impact_ledger structure
  const resImpact = await fetch(`${url}/rest/v1/impact_ledger?select=*&limit=1`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
  })
  console.log('impact_ledger REST query status:', resImpact.status)

  // 4. Check recommendation_feedback structure
  const resFeedback = await fetch(`${url}/rest/v1/recommendation_feedback?select=*&limit=1`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${anonKey}` }
  })
  console.log('recommendation_feedback REST query status:', resFeedback.status)
}

auditStage3CHosted().catch(console.error)
