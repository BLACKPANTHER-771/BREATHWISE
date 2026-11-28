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

async function checkImpactLedgerNulls() {
  const { url, anonKey } = loadEnv()
  const client = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // Try querying public.impact_ledger
  const { data, error } = await client
    .from('impact_ledger')
    .select('id, action_date, created_at')
    .is('action_date', null)

  console.log('Query for action_date IS NULL result:')
  console.log('Error:', error?.message || 'None')
  console.log('Rows found:', data ? data.length : 'N/A')
}

checkImpactLedgerNulls().catch(console.error)
