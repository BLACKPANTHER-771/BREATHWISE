/**
 * Test Suite: Phase 6C.1 — Clean-Air Routing Evidence, Safety & Integrity Audit
 * Run with: ./node_modules/.bin/jiti scripts/test-phase6c1-routing-audit.ts
 */

import {
  cpcbAqiToPm25Concentration,
  calculateEstimatedInhaledMass,
  VENTILATION_RATES,
  PRESET_CLEAN_ROUTES,
  buildRouteGeoJson,
} from '../lib/air-providers/routing';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, details?: string) {
  if (condition) {
    console.log(`  ✓ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ✗ FAIL: ${testName}${details ? ` — ${details}` : ''}`);
    failed++;
  }
}

console.log('\n=== BreatheWise Phase 6C.1: Clean-Air Routing Evidence & Integrity Audit ===\n');

// Suite 1: CPCB Sub-Index Inversion (AQI -> PM2.5 Concentration µg/m³)
console.log('--- Suite 1: CPCB AQI to PM2.5 Concentration Inversion ---');

// Good (0-50 AQI -> 0-30 µg/m³)
const pm25Good = cpcbAqiToPm25Concentration(25);
assert(pm25Good === 15.0, 'AQI 25 converts to exactly 15.0 µg/m³ PM2.5', `Got: ${pm25Good}`);

// Satisfactory (51-100 AQI -> 31-60 µg/m³)
const pm25Sat = cpcbAqiToPm25Concentration(75);
assert(pm25Sat >= 44 && pm25Sat <= 46, 'AQI 75 converts to ~45.2 µg/m³ PM2.5', `Got: ${pm25Sat}`);

// Moderate (101-200 AQI -> 61-90 µg/m³)
const pm25Mod = cpcbAqiToPm25Concentration(154);
assert(pm25Mod >= 75 && pm25Mod <= 78, 'AQI 154 converts to ~76.5 µg/m³ PM2.5 (Clean Route)', `Got: ${pm25Mod}`);

// Poor (201-300 AQI -> 91-120 µg/m³)
const pm25Poor = cpcbAqiToPm25Concentration(288);
assert(pm25Poor >= 115 && pm25Poor <= 118, 'AQI 288 converts to ~116.5 µg/m³ PM2.5 (Standard Route)', `Got: ${pm25Poor}`);

// Verify AQI is NOT used as concentration
assert(
  pm25Poor !== 288,
  'AQI (288) is strictly distinguished from true PM2.5 concentration (~116.5 µg/m³)'
);

// Suite 2: Inhaled Particulate Mass Dimensional Analysis (EPA Exposure Factors)
console.log('\n--- Suite 2: Inhaled Mass Formula & Ventilation Rates ---');

// Standard route: 116.5 µg/m³ concentration, 26 min (0.433 hr), Ve = 0.9 m³/hr
const stdMass = calculateEstimatedInhaledMass(116.5, 26, VENTILATION_RATES.LIGHT_COMMUTE);
assert(stdMass >= 44 && stdMass <= 46, 'Standard commute yields ~45.4 µg inhaled PM2.5', `Got: ${stdMass}`);

// Clean route: 76.5 µg/m³ concentration, 30 min (0.500 hr), Ve = 0.9 m³/hr
const cleanMass = calculateEstimatedInhaledMass(76.5, 30, VENTILATION_RATES.LIGHT_COMMUTE);
assert(cleanMass >= 33 && cleanMass <= 36, 'Clean detour yields ~34.4 µg inhaled PM2.5', `Got: ${cleanMass}`);

// Exposure Reduction Accounting for Commute Time Extension:
// The concentration is 34% lower (76.5 vs 116.5), but 4 extra minutes (+15% travel time)
// reduces net inhaled mass benefit from 34% down to ~24%
const netAvoidedMass = Math.round((stdMass - cleanMass) * 10) / 10;
const netReductionPct = Math.round(((stdMass - cleanMass) / stdMass) * 100);

assert(netAvoidedMass > 0, `Avoided particulate mass is positive (Got: ${netAvoidedMass} µg)`);
assert(
  netReductionPct < 50,
  `Net exposure reduction (~${netReductionPct}%) realistically reflects time-attenuated benefit (< 50% unattenuated claim)`
);

// Suite 3: Routing Integrity & Preset Corridor Verification
console.log('\n--- Suite 3: Route Integrity & Prototype Classification ---');

const anandRoute = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'];
assert(!!anandRoute, 'Anand Vihar to Chanakyapuri corridor exists');
assert(
  anandRoute.modelStatus === 'illustrative_prototype',
  'Corridor is explicitly flagged as illustrative_prototype (not measured personal dosimetry)'
);
assert(
  typeof anandRoute.limitationsDisclaimer === 'string' && anandRoute.limitationsDisclaimer.length > 50,
  'Explicit limitations disclaimer is attached to route plan'
);
assert(
  anandRoute.standardRoute.coordinates.length >= 2,
  'Standard route LineString has at least 2 connected coordinates'
);
assert(
  anandRoute.cleanRoute.coordinates.length >= 2,
  'Clean route LineString has at least 2 connected coordinates'
);

const dwarkaRoute = PRESET_CLEAN_ROUTES['dwarka-to-connaught-place'];
assert(!!dwarkaRoute, 'Dwarka to Connaught Place corridor exists');
assert(
  dwarkaRoute.modelStatus === 'illustrative_prototype',
  'Dwarka corridor is explicitly flagged as illustrative_prototype'
);

// Suite 4: GeoJSON LineString & Point Feature Export
console.log('\n--- Suite 4: GeoJSON Export Structure ---');

const geojson = buildRouteGeoJson(anandRoute);
assert(geojson.features.length === 4, 'Exports exactly 4 GeoJSON features (2 LineStrings, 2 Points)');
assert(geojson.features[0].geometry.type === 'LineString', 'Feature 0 is a LineString (Standard Route)');
assert(geojson.features[1].geometry.type === 'LineString', 'Feature 1 is a LineString (Clean Route)');
assert(geojson.features[2].geometry.type === 'Point', 'Feature 2 is a Point (Origin)');
assert(geojson.features[3].geometry.type === 'Point', 'Feature 3 is a Point (Destination)');

console.log(`\n=== Test Results: ${passed} Passed, ${failed} Failed ===\n`);

if (failed > 0) {
  process.exit(1);
} else {
  console.log('ALL PHASE 6C.1 ROUTING AUDIT TESTS PASSED SUCCESSFULLY.\n');
  process.exit(0);
}
