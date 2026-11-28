import fs from 'fs';
import path from 'path';

const MIGRATIONS_DIR = path.join(process.cwd(), 'supabase', 'migrations');

const EXPECTED_TABLES = [
  'profiles',
  'user_preferences',
  'locations',
  'household_members',
  'rooms',
  'stations',
  'aqi_observations',
  'aqi_forecasts',
  'evidence_sources',
  'recommendations',
  'recommendation_feedback',
  'indoor_assessments',
  'impact_ledger',
  'notifications',
  'community_reports',
  'community_challenges',
  'ai_audit_log',
  'admin_roles'
];

function runValidation() {
  console.log('=== Stage 2A Static SQL Migration Validator ===\n');

  const files = [
    '20261123000001_initial_schema.sql',
    '20261123000002_rls_policies.sql',
    '20261123000003_triggers_and_seed.sql'
  ];

  let hasErrors = false;

  const fileContents = files.map(file => {
    const fullPath = path.join(MIGRATIONS_DIR, file);
    if (!fs.existsSync(fullPath)) {
      console.error(`❌ Migration file missing: ${file}`);
      hasErrors = true;
      return '';
    }
    return fs.readFileSync(fullPath, 'utf8');
  });

  const [schemaSql, rlsSql, seedSql] = fileContents;

  // 1. Verify all 18 tables defined in schema
  console.log('1. Checking table declarations in schema...');
  for (const tbl of EXPECTED_TABLES) {
    const regex = new RegExp(`CREATE TABLE IF NOT EXISTS public\\.${tbl}\\b`, 'i');
    if (!regex.test(schemaSql)) {
      console.error(`❌ Missing table definition: public.${tbl}`);
      hasErrors = true;
    } else {
      console.log(`  ✓ Table public.${tbl} defined`);
    }
  }

  // 2. Verify RLS enabled on all 18 tables
  console.log('\n2. Checking Row Level Security on all 18 tables...');
  for (const tbl of EXPECTED_TABLES) {
    const regex = new RegExp(`ALTER TABLE public\\.${tbl} ENABLE ROW LEVEL SECURITY;`, 'i');
    if (!regex.test(rlsSql)) {
      console.error(`❌ Missing RLS enable for public.${tbl}`);
      hasErrors = true;
    } else {
      console.log(`  ✓ RLS enabled for public.${tbl}`);
    }
  }

  // 3. Verify recommendations CHECK constraints
  console.log('\n3. Checking recommendations CHECK constraints...');
  const normalizedSchema = schemaSql.replace(/\s+/g, ' ');
  const categoryExpected = ["'exercise'", "'commute'", "'indoor'", "'masking'", "'routine'", "'alert'", "'outdoor-activity'", "'indoor-air'", "'health'", "'sustainable'"];
  const priorityExpected = ["'critical-safety'", "'high'", "'general'", "'medium'", "'low'"];

  const hasAllCategories = categoryExpected.every(cat => schemaSql.includes(cat));
  const hasAllPriorities = priorityExpected.every(pri => schemaSql.includes(pri));

  if (!hasAllCategories) {
    console.error('❌ category CHECK constraint not expanded to include Phase 4 categories!');
    hasErrors = true;
  } else {
    console.log('  ✓ Category constraint correctly includes all Phase 4 categories');
  }

  if (!hasAllPriorities) {
    console.error('❌ priority CHECK constraint not expanded to include Phase 4 priorities!');
    hasErrors = true;
  } else {
    console.log('  ✓ Priority constraint correctly includes all Phase 4 priorities');
  }

  // 4. Verify search_path on all SECURITY DEFINER functions
  console.log('\n4. Checking search_path isolation on SECURITY DEFINER functions...');
  const filesToCheck = [
    { name: '20261123000002_rls_policies.sql', content: rlsSql },
    { name: '20261123000003_triggers_and_seed.sql', content: seedSql }
  ];

  for (const f of filesToCheck) {
    const lines = f.content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (line.startsWith('--')) continue; // Skip SQL comments
      if (line.includes('SECURITY DEFINER')) {
        // Check the function declaration line or immediate trailing tokens
        const window = lines.slice(Math.max(0, i - 2), Math.min(lines.length, i + 3)).join(' ');
        if (!window.includes('SET search_path = public, pg_temp')) {
          console.error(`❌ SECURITY DEFINER in ${f.name} around line ${i + 1} missing SET search_path = public, pg_temp: ${lines[i]}`);
          hasErrors = true;
        } else {
          console.log(`  ✓ SECURITY DEFINER in ${f.name} line ${i + 1} has explicit search_path isolation`);
        }
      }
    }
  }

  // 5. Verify ai_audit_log RLS policy
  console.log('\n5. Checking ai_audit_log RLS insertion policy...');
  const aiAuditSection = rlsSql.split('-- 17. AI Audit Log')[1]?.split('-- 18. Admin Roles')[0] || '';
  if (
    aiAuditSection.includes('Allow server-side audit insertion') &&
    aiAuditSection.includes("auth.role() = 'service_role'") &&
    !aiAuditSection.includes('auth.uid()')
  ) {
    console.log('  ✓ ai_audit_log insertion strictly restricted to trusted server-side (service_role only)');
  } else {
    console.error('❌ ai_audit_log policy does not match trusted server-side restriction!');
    hasErrors = true;
  }

  // 6. Verify Execution Permissions on Functions
  console.log('\n6. Checking function execution permissions...');
  if (rlsSql.includes("REVOKE EXECUTE ON FUNCTION public.is_admin(TEXT) FROM PUBLIC;") &&
      rlsSql.includes("GRANT EXECUTE ON FUNCTION public.is_admin(TEXT) TO anon, authenticated, service_role;")) {
    console.log('  ✓ public.is_admin execution permissions properly restricted and granted');
  } else {
    console.error('❌ public.is_admin missing explicit REVOKE/GRANT execution permissions!');
    hasErrors = true;
  }

  if (seedSql.includes("REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC;") &&
      seedSql.includes("GRANT EXECUTE ON FUNCTION public.handle_new_user() TO postgres, service_role;")) {
    console.log('  ✓ public.handle_new_user execution permissions strictly isolated from public RPC');
  } else {
    console.error('❌ public.handle_new_user missing explicit REVOKE/GRANT execution permissions!');
    hasErrors = true;
  }

  // 7. Verify Safe Idempotent Backfill
  console.log('\n7. Checking Safe Idempotent Backfill in migration 3...');
  const hasProfileBackfill = seedSql.includes('INSERT INTO public.profiles') &&
                             seedSql.includes('FROM auth.users') &&
                             seedSql.includes('ON CONFLICT (id) DO NOTHING;') &&
                             seedSql.includes("'BreatheWise User'");
  const hasPrefBackfill = seedSql.includes('INSERT INTO public.user_preferences') &&
                          seedSql.includes('FROM auth.users') &&
                          seedSql.includes('ON CONFLICT (user_id) DO NOTHING;');
  if (!hasProfileBackfill) {
    console.error('❌ Missing safe idempotent profiles backfill with fallback from auth.users!');
    hasErrors = true;
  } else {
    console.log('  ✓ Idempotent profiles backfill from auth.users present with robust null-safety fallback');
  }

  if (!hasPrefBackfill) {
    console.error('❌ Missing safe idempotent user_preferences backfill from auth.users!');
    hasErrors = true;
  } else {
    console.log('  ✓ Idempotent user_preferences backfill from auth.users present');
  }

  if (hasErrors) {
    console.error('\n❌ Stage 2A Migration SQL Validation FAILED');
    process.exit(1);
  } else {
    console.log('\n✅ Stage 2A Migration SQL Validation PASSED with 100% compliance across all 18 tables!');
  }
}

runValidation();
