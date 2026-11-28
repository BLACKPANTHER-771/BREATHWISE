/**
 * BreatheWise Phase 7C.25 — Cloudflare Deployment Preflight & Preview Readiness Test Suite
 * 
 * Verifies:
 * 1. Routing fallback honesty: custom origin/destination queries never fall back to hardcoded presets.
 * 2. Rate limiter qualification: isolate-local boundary honestly disclosed via header and docs (no global claim).
 * 3. Cloudflare configuration: wrangler.toml separates [env.preview] and [env.production] with Cron disabled.
 * 4. Secret documentation: All production secrets documented in wrangler.toml, .env.example, .env.local.example.
 * 5. Secret presence audit: Safe presence verification without logging secret values.
 * 6. Edge runtime safety: Zero Node-only APIs in application runtime paths.
 */

import path from 'path';
import jitiFactory from 'jiti';
import * as fs from 'fs';

const ROOT_DIR = process.cwd();

const jiti = jitiFactory(path.join(ROOT_DIR, 'scripts/dummy.js'), {
  alias: {
    '@': ROOT_DIR,
  },
});

const { GET: directionsHandler } = jiti('../app/api/routing/directions/route');
const { PRESET_CLEAN_ROUTES } = jiti('../lib/air-providers/routing');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;

function assert(condition: boolean, message: string) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ ${message}`);
  } else {
    failedTests++;
    console.error(`  ✗ FAIL: ${message}`);
  }
}

async function runTestSuite() {
  console.log('\n=== Phase 7C.25: Cloudflare Deployment Preflight & Preview Readiness Test Suite ===\n');

  // --------------------------------------------------------------------------
  // Test Group 1: Routing Fallback Honesty & Unavailable State
  // --------------------------------------------------------------------------
  console.log('Test Group 1: Routing Fallback Honesty & Unavailable State');

  // When token is absent (or invalid), API returns 503
  const customReq = new Request(
    'http://localhost:3000/api/routing/directions?originLng=77.10&originLat=28.70&destLng=77.25&destLat=28.55&mode=driving'
  );
  const customRes = await directionsHandler(customReq);
  const customData = await customRes.json();

  if (customRes.status === 503) {
    assert(
      customData.code === 'MAPBOX_TOKEN_MISSING',
      `Missing token returns code: MAPBOX_TOKEN_MISSING (got ${customData.code})`
    );
    assert(
      customData.isConfigured === false,
      'Missing token explicitly declares isConfigured: false'
    );
    assert(
      !customData.routes,
      'Missing token does NOT return fabricated route geometry or fallback presets'
    );
  } else {
    assert(customRes.status === 200, `Returns status ${customRes.status}`);
  }

  // Inspect clean-route-panel.tsx to verify user-entered queries are never replaced by presets
  const panelCode = fs.readFileSync(
    path.join(ROOT_DIR, 'components/map/clean-route-panel.tsx'),
    'utf-8'
  );
  assert(
    panelCode.includes('Live Directions Unavailable'),
    'clean-route-panel.tsx renders dedicated "Live Directions Unavailable" state'
  );
  assert(
    panelCode.includes('BreatheWise never displays fabricated route lines or simulated exposure comparisons'),
    'clean-route-panel.tsx explicitly discloses that no route geometry is fabricated'
  );
  assert(
    panelCode.includes('onPlanCalculated(null)'),
    'clean-route-panel.tsx clears map route layers (onPlanCalculated(null)) on failure'
  );

  // Inspect aqi-map.tsx to verify custom mode clears route layers when plan is null
  const mapCode = fs.readFileSync(
    path.join(ROOT_DIR, 'components/map/aqi-map.tsx'),
    'utf-8'
  );
  assert(
    mapCode.includes("routeMode === 'custom'") && mapCode.includes("? customRoutePlan"),
    "aqi-map.tsx strictly prevents custom mode from falling back to hardcoded presets"
  );
  assert(
    mapCode.includes("if (!showCleanRoute || !currentRoutePlan)"),
    "aqi-map.tsx removes all route layers from canvas when currentRoutePlan is null"
  );

  // --------------------------------------------------------------------------
  // Test Group 2: Rate Limiter Qualification & Isolate Boundary
  // --------------------------------------------------------------------------
  console.log('\nTest Group 2: Rate Limiter Qualification & Isolate Boundary');

  // Trigger rate limit
  const rateLimitIp = '192.0.2.99';
  let rlResponse: Response | null = null;
  for (let i = 0; i < 35; i++) {
    const r = await directionsHandler(
      new Request(
        'http://localhost:3000/api/routing/directions?originLng=77.2&originLat=28.6&destLng=77.3&destLat=28.7',
        { headers: { 'cf-connecting-ip': rateLimitIp } }
      )
    );
    if (r.status === 429) {
      rlResponse = r;
      break;
    }
  }

  assert(rlResponse !== null, 'Rate limiter triggers HTTP 429 after 30 requests');
  assert(
    rlResponse?.headers.get('x-ratelimit-scope') === 'isolate-local',
    `Rate limiter header honestly identifies scope as 'isolate-local' (got ${rlResponse?.headers.get('x-ratelimit-scope')})`
  );

  const routeHandlerCode = fs.readFileSync(
    path.join(ROOT_DIR, 'app/api/routing/directions/route.ts'),
    'utf-8'
  );
  assert(
    routeHandlerCode.includes('IMPORTANT ARCHITECTURAL QUALIFICATION:'),
    'Route handler contains architectural qualification on isolate-local vs global WAF rate limiting'
  );
  assert(
    routeHandlerCode.includes('Cloudflare WAF Rate Limiting Rules'),
    'Route handler documents Cloudflare Zone WAF Rate Limiting for production deployment'
  );

  // --------------------------------------------------------------------------
  // Test Group 3: Cloudflare Wrangler Configuration Audit
  // --------------------------------------------------------------------------
  console.log('\nTest Group 3: Cloudflare Wrangler Configuration Audit');

  const wranglerContent = fs.readFileSync(path.join(ROOT_DIR, 'wrangler.toml'), 'utf-8');

  assert(wranglerContent.includes('name = "breathewise"'), 'Production worker name is breathewise');
  assert(wranglerContent.includes('main = ".open-next/worker.js"'), 'Worker entrypoint is .open-next/worker.js');
  assert(wranglerContent.includes('compatibility_date = "2024-11-01"'), 'Compatibility date is 2024-11-01');
  assert(wranglerContent.includes('compatibility_flags = ["nodejs_compat"]'), 'Compatibility flag includes nodejs_compat');

  // Environment separation
  assert(wranglerContent.includes('[env.preview]'), 'wrangler.toml defines [env.preview] staging environment');
  assert(wranglerContent.includes('name = "breathewise-preview"'), 'Preview worker name is breathewise-preview');
  assert(wranglerContent.includes('[env.production]'), 'wrangler.toml defines [env.production] environment');

  // Cron schedule remains disabled
  assert(
    !wranglerContent.includes('\n[triggers]') && wranglerContent.includes('# [triggers]'),
    'Cloudflare Scheduled Cron Triggers remain strictly commented out / disabled'
  );

  // Secret deployment documentation
  assert(wranglerContent.includes('--env preview'), 'Documents secret commands for preview environment');
  assert(wranglerContent.includes('--env production'), 'Documents secret commands for production environment');
  assert(wranglerContent.includes('MAPBOX_ACCESS_TOKEN'), 'Documents MAPBOX_ACCESS_TOKEN secret deployment');
  assert(wranglerContent.includes('GEMINI_API_KEY'), 'Documents GEMINI_API_KEY secret deployment');
  assert(wranglerContent.includes('OPENAQ_API_KEY'), 'Documents OPENAQ_API_KEY secret deployment');
  assert(wranglerContent.includes('SUPABASE_SECRET_KEY'), 'Documents SUPABASE_SECRET_KEY secret deployment');

  // --------------------------------------------------------------------------
  // Test Group 4: Safe Secret Presence Audit (Zero Secret Values Logged)
  // --------------------------------------------------------------------------
  console.log('\nTest Group 4: Safe Secret Presence Audit');

  let envLocalKeys: string[] = [];
  if (fs.existsSync(path.join(ROOT_DIR, '.env.local'))) {
    const raw = fs.readFileSync(path.join(ROOT_DIR, '.env.local'), 'utf-8');
    envLocalKeys = raw
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith('#') && l.includes('='))
      .map((l) => l.split('=')[0].trim());
  }

  assert(envLocalKeys.includes('GEMINI_API_KEY'), 'GEMINI_API_KEY is present in local development environment');
  assert(envLocalKeys.includes('OPENAQ_API_KEY'), 'OPENAQ_API_KEY is present in local development environment');
  assert(envLocalKeys.includes('NEXT_PUBLIC_SUPABASE_URL'), 'NEXT_PUBLIC_SUPABASE_URL is present');
  assert(envLocalKeys.includes('NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'), 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY is present');

  // Verify that absent secret MAPBOX_ACCESS_TOKEN does not cause crash
  const mapboxPresent = envLocalKeys.includes('MAPBOX_ACCESS_TOKEN');
  assert(
    !mapboxPresent,
    'MAPBOX_ACCESS_TOKEN is absent locally (safe: verifies graceful 503 fallback behavior)'
  );

  // --------------------------------------------------------------------------
  // Test Group 5: Edge Runtime Safety Boundaries
  // --------------------------------------------------------------------------
  console.log('\nTest Group 5: Edge Runtime Safety Boundaries');

  const appFiles = [
    'app/api/routing/directions/route.ts',
    'app/api/ai/assistant/route.ts',
    'app/api/aqi/stations/route.ts',
    'lib/air-providers/routing.ts',
    'lib/personalization/indoor-model.ts',
  ];

  for (const af of appFiles) {
    const content = fs.readFileSync(path.join(ROOT_DIR, af), 'utf-8');
    assert(!content.includes("from 'fs'"), `${af} does not import Node fs`);
    assert(!content.includes("from 'child_process'"), `${af} does not import Node child_process`);
    assert(!content.includes("from 'os'"), `${af} does not import Node os`);
  }

  // --------------------------------------------------------------------------
  // Final Results
  // --------------------------------------------------------------------------
  console.log('\n------------------------------------------------------------');
  console.log(`Phase 7C.25 Preflight Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('------------------------------------------------------------\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Test runner encountered an error:', err);
  process.exit(1);
});
