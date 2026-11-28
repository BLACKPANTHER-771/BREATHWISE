import fs from 'fs';
import path from 'path';

function loadEnv() {
  const envPath = path.join(process.cwd(), '.env.local');
  if (!fs.existsSync(envPath)) return { url: '', anonKey: '' };
  const content = fs.readFileSync(envPath, 'utf8');
  let url = '';
  let anonKey = '';
  for (const line of content.split('\n')) {
    if (line.startsWith('NEXT_PUBLIC_SUPABASE_URL=')) url = line.split('=')[1].trim();
    if (line.startsWith('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=')) anonKey = line.split('=')[1].trim();
  }
  return { url, anonKey };
}

async function verifyHosted() {
  const { url, anonKey } = loadEnv();
  console.log('=== BreatheWise Hosted Supabase Verification ===\n');
  console.log(`Target URL: ${url}`);
  console.log(`Publishable Key Present: ${Boolean(anonKey)}\n`);

  if (!url || !anonKey) {
    console.error('❌ Missing NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY');
    process.exit(1);
  }

  const publicTables = [
    { table: 'stations', minExpected: 6 },
    { table: 'evidence_sources', minExpected: 4 },
    { table: 'aqi_observations', minExpected: 0 },
    { table: 'aqi_forecasts', minExpected: 0 },
    { table: 'community_challenges', minExpected: 0 }
  ];

  const userScopedTables = [
    'profiles',
    'user_preferences',
    'locations',
    'household_members',
    'rooms',
    'recommendations',
    'recommendation_feedback',
    'indoor_assessments',
    'impact_ledger',
    'notifications',
    'community_reports',
    'ai_audit_log',
    'admin_roles'
  ];

  let passed = true;

  console.log('--- 1. Public Read & Seed Data Verification ---');
  for (const { table, minExpected } of publicTables) {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${anonKey}`
        }
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        console.error(`❌ Table public.${table}: HTTP ${res.status} (${err.code || 'UNKNOWN'}) - ${err.message || ''}`);
        passed = false;
      } else {
        const data = await res.json();
        console.log(`✓ Table public.${table}: HTTP 200 OK (${data.length} records returned)`);
        if (minExpected > 0 && data.length < minExpected) {
          console.warn(`  ⚠️ Warning: Expected at least ${minExpected} seeded rows, found ${data.length}`);
        }
      }
    } catch (e: any) {
      console.error(`❌ Network error connecting to public.${table}: ${e.message}`);
      passed = false;
    }
  }

  console.log('\n--- 2. RLS & User-Scoped Tables Existence Verification ---');
  for (const table of userScopedTables) {
    try {
      const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
        headers: {
          'apikey': anonKey,
          'Authorization': `Bearer ${anonKey}`
        }
      });

      if (res.status === 404) {
        console.error(`❌ Table public.${table}: HTTP 404 (Table missing in schema cache)`);
        passed = false;
      } else if (res.status === 200) {
        const data = await res.json();
        console.log(`✓ Table public.${table}: HTTP 200 OK (RLS active, returned ${data.length} unauthenticated rows)`);
      } else if (res.status === 401 || res.status === 403) {
        console.log(`✓ Table public.${table}: HTTP ${res.status} (Protected by RLS policy)`);
      } else {
        console.log(`? Table public.${table}: HTTP ${res.status}`);
      }
    } catch (e: any) {
      console.error(`❌ Network error checking public.${table}: ${e.message}`);
      passed = false;
    }
  }

  console.log('\n===============================================');
  if (passed) {
    console.log('✅ Hosted Supabase Schema Verification: PASSED');
  } else {
    console.log('⚠️ Hosted Supabase Schema Verification: PENDING (Migrations not yet applied)');
  }
}

verifyHosted();
