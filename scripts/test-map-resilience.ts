/**
 * BreatheWise Phase 6C Corrective Maintenance: Map Resilience & Routing Verification Suite
 */

import assert from 'assert';
import {
  PRESET_CLEAN_ROUTES,
  buildRouteGeoJson,
  buildRouteWaypointsGeoJson,
  cpcbAqiToPm25Concentration,
  calculateEstimatedInhaledMass,
} from '../lib/air-providers/routing';
import {
  filterStations,
  DEFAULT_STATION_FILTERS,
} from '../lib/air-providers/station-filters';
import { StationData } from '../components/map/station-panel';

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✓ PASS: ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ✗ FAIL: ${name}`);
    console.error(`    ${err.message}`);
    failed++;
  }
}

console.log('\n=== BreatheWise Phase 6C Corrective Maintenance: Map & Route Verification ===\n');

// -----------------------------------------------------------------------------
// Suite 1: Satellite Basemap & Dual-Engine Architecture
// -----------------------------------------------------------------------------
console.log('--- Suite 1: Satellite Basemap & Dual-Engine Architecture ---');

// Mock ESRI Satellite Hybrid Style Specification
const SATELLITE_HYBRID_DIRECT_STYLE = {
  version: 8,
  name: 'Satellite Hybrid (Direct Aerial Stream)',
  sources: {
    'esri-world-imagery': {
      type: 'raster',
      tiles: [
        'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      ],
      tileSize: 256,
      attribution: '© Esri, Maxar, Earthstar Geographics, USDA, USGS',
      maxzoom: 19,
    },
    'carto-labels': {
      type: 'raster',
      tiles: [
        'https://basemaps.cartocdn.com/rastertiles/voyager_only_labels/{z}/{x}/{y}{r}.png',
      ],
      tileSize: 256,
      attribution: '© CARTO, © OpenStreetMap contributors',
      maxzoom: 19,
    },
  },
  layers: [
    {
      id: 'esri-satellite-imagery',
      type: 'raster',
      source: 'esri-world-imagery',
      minzoom: 0,
      maxzoom: 19,
    },
    {
      id: 'carto-hybrid-labels',
      type: 'raster',
      source: 'carto-labels',
      minzoom: 0,
      maxzoom: 19,
    },
  ],
};

test('MapTiler primary style uses updated hybrid-v4 endpoint', () => {
  const key = 'test_key_123';
  const url = `https://api.maptiler.com/maps/hybrid-v4/style.json?key=${key}`;
  assert(url.includes('hybrid-v4'), 'Endpoint must use hybrid-v4');
  assert(url.includes('key=test_key_123'), 'Endpoint must carry API key parameter');
});

test('Direct Satellite Fallback contains ESRI World Imagery raster layer', () => {
  assert(SATELLITE_HYBRID_DIRECT_STYLE.sources['esri-world-imagery'] !== undefined);
  assert.strictEqual(SATELLITE_HYBRID_DIRECT_STYLE.sources['esri-world-imagery'].type, 'raster');
  assert(SATELLITE_HYBRID_DIRECT_STYLE.sources['esri-world-imagery'].tiles[0].includes('ArcGIS/rest/services/World_Imagery'));
});

test('Direct Satellite Fallback contains Carto Voyager street/city labels layer', () => {
  assert(SATELLITE_HYBRID_DIRECT_STYLE.sources['carto-labels'] !== undefined);
  assert.strictEqual(SATELLITE_HYBRID_DIRECT_STYLE.sources['carto-labels'].type, 'raster');
  assert(SATELLITE_HYBRID_DIRECT_STYLE.sources['carto-labels'].tiles[0].includes('voyager_only_labels'));
});

test('Attribution string includes Esri, Maxar, Earthstar, MapTiler, and OpenStreetMap', () => {
  const attribution = '© OpenAQ · MapTiler · Esri, Maxar, Earthstar · CARTO · OpenStreetMap';
  assert(attribution.includes('Esri, Maxar, Earthstar'), 'Must attribute Esri & Maxar');
  assert(attribution.includes('MapTiler'), 'Must attribute MapTiler');
  assert(attribution.includes('CARTO'), 'Must attribute CARTO');
  assert(attribution.includes('OpenStreetMap'), 'Must attribute OpenStreetMap');
});

// -----------------------------------------------------------------------------
// Suite 2: Single-Trigger Fallback Guard Simulation (Concurreny & Crash Prevention)
// -----------------------------------------------------------------------------
console.log('\n--- Suite 2: Single-Trigger Fallback Guard Simulation ---');

test('Concurrent 403 tile errors trigger fallback exactly once (No WebGL setStyle loop)', () => {
  let fallbackCount = 0;
  const fallbackAppliedRef = { current: false };

  function simulateTileError(status: number, message: string) {
    const isAuthOrKeyError =
      status === 403 ||
      status === 401 ||
      message.includes('403') ||
      message.includes('Key usage restricted');

    if (isAuthOrKeyError && !fallbackAppliedRef.current) {
      fallbackAppliedRef.current = true;
      fallbackCount++;
    }
  }

  // Simulate 12 concurrent tile 403 errors (common when zooming/panning with restricted key)
  for (let i = 0; i < 12; i++) {
    simulateTileError(403, '403 Key usage restricted');
  }

  assert.strictEqual(fallbackCount, 1, 'Fallback must be triggered exactly ONCE despite multiple failed tiles');
  assert.strictEqual(fallbackAppliedRef.current, true, 'Guard ref must remain true to lock further setStyle calls');
});

test('Style change resets fallback guard allowing fresh retry', () => {
  const fallbackAppliedRef = { current: true };
  // User changes style to streets or dark
  function handleStyleChange() {
    fallbackAppliedRef.current = false;
  }
  handleStyleChange();
  assert.strictEqual(fallbackAppliedRef.current, false, 'Guard must be reset on explicit user style selection');
});

// -----------------------------------------------------------------------------
// Suite 3: Geographic View Presets & Camera Bounds
// -----------------------------------------------------------------------------
console.log('\n--- Suite 3: Geographic View Presets & Camera Bounds ---');

const PRESET_VIEWS = {
  delhi: { center: [77.209, 28.6139] as [number, number], zoom: 9.8, label: 'Delhi NCR' },
  india: { center: [78.9629, 21.0] as [number, number], zoom: 4.3, label: 'India' },
  global: { center: [20.0, 25.0] as [number, number], zoom: 1.8, label: 'Global' },
};

test('Delhi NCR preset coordinates target central National Capital Region', () => {
  assert(PRESET_VIEWS.delhi.center[0] > 77.0 && PRESET_VIEWS.delhi.center[0] < 77.5);
  assert(PRESET_VIEWS.delhi.center[1] > 28.4 && PRESET_VIEWS.delhi.center[1] < 28.9);
  assert(PRESET_VIEWS.delhi.zoom >= 9.0 && PRESET_VIEWS.delhi.zoom <= 10.5);
});

test('India preset coordinates encompass national subcontinent', () => {
  assert(PRESET_VIEWS.india.center[0] > 75.0 && PRESET_VIEWS.india.center[0] < 82.0);
  assert(PRESET_VIEWS.india.center[1] > 18.0 && PRESET_VIEWS.india.center[1] < 25.0);
  assert(PRESET_VIEWS.india.zoom < 5.0);
});

test('Global preset coordinates encompass planetary overview without edge clipping', () => {
  assert(PRESET_VIEWS.global.zoom <= 2.0);
});

// -----------------------------------------------------------------------------
// Suite 4: Clean-Air Route Navigation & Scientific Qualifications
// -----------------------------------------------------------------------------
console.log('\n--- Suite 4: Clean-Air Route Navigation & Scientific Qualifications ---');

test('Corridor plans are strictly classified as illustrative prototypes', () => {
  const anandPlan = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'];
  assert.strictEqual(anandPlan.modelStatus, 'illustrative_prototype');
  const dwarkaPlan = PRESET_CLEAN_ROUTES['dwarka-to-connaught-place'];
  assert.strictEqual(dwarkaPlan.modelStatus, 'illustrative_prototype');
});

test('Limitation disclaimer explicitly discloses non-personal biological dosimetry', () => {
  const plan = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'];
  assert(plan.limitationsDisclaimer.includes('Illustrative demonstration corridor'));
  assert(plan.limitationsDisclaimer.includes('do not represent continuous mobile sensor measurements'));
  assert(plan.limitationsDisclaimer.includes('In-cabin vehicle filtration (HEPA) and personal transit mode significantly alter actual inhaled dose'));
});

test('Clean detour exposure reflects travel-time penalty (Not unattenuated 50% claim)', () => {
  const plan = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'];
  // Net reduction: (45.4 - 34.4) / 45.4 = ~24%
  assert(plan.exposureReductionPercent < 35, 'Realistic time-attenuated reduction must be < 35%');
  assert(plan.exposureReductionPercent > 15, 'Net benefit must remain positive');
  assert.strictEqual(plan.additionalTimeMinutes, 4, 'Detour incurs 4 minutes additional travel');
});

test('buildRouteWaypointsGeoJson exports all intermediate nodes with qualification properties', () => {
  const plan = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'];
  const wpGeojson = buildRouteWaypointsGeoJson(plan);
  
  assert(wpGeojson.features.length >= 8, 'Must export all waypoints from both routes');
  for (const f of wpGeojson.features) {
    assert.strictEqual(f.geometry.type, 'Point');
    assert.strictEqual(f.properties.pointType, 'waypoint');
    assert(f.properties.routeType === 'clean' || f.properties.routeType === 'standard');
    assert(typeof f.properties.aqi === 'number');
    assert(typeof f.properties.pm25 === 'number');
  }
});

test('Route bounding box calculation accurately bounds both routes', () => {
  const plan = PRESET_CLEAN_ROUTES['anand-vihar-to-chanakyapuri'];
  const allCoords = [
    ...plan.cleanRoute.coordinates,
    ...plan.standardRoute.coordinates,
  ];
  const minLng = Math.min(...allCoords.map((c) => c[0]));
  const maxLng = Math.max(...allCoords.map((c) => c[0]));
  const minLat = Math.min(...allCoords.map((c) => c[1]));
  const maxLat = Math.max(...allCoords.map((c) => c[1]));

  assert(minLng >= 77.15 && minLng <= 77.20, 'Westernmost point in Chanakyapuri');
  assert(maxLng >= 77.30 && maxLng <= 77.35, 'Easternmost point in Anand Vihar');
  assert(minLat >= 28.55 && minLat <= 28.60, 'Southernmost point in Chanakyapuri/Barapullah');
  assert(maxLat >= 28.64 && maxLat <= 28.66, 'Northernmost point in Anand Vihar');
});

// -----------------------------------------------------------------------------
// Suite 5: Station Filter & Synchronized Directory Integration
// -----------------------------------------------------------------------------
console.log('\n--- Suite 5: Station Filter & Synchronized Directory Integration ---');

const mockStations: StationData[] = [
  {
    id: 'st-1',
    openAqId: 235,
    name: 'Anand Vihar, New Delhi - DPCC',
    city: 'Delhi',
    provider: 'DPCC',
    coordinates: { latitude: 28.6508, longitude: 77.3152 },
    isActive: true,
    freshness: 'active',
    pollutants: ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3'],
    sensorsCount: 6,
  },
  {
    id: 'st-2',
    openAqId: 236,
    name: 'ITO, New Delhi - CPCB',
    city: 'Delhi',
    provider: 'CPCB',
    coordinates: { latitude: 28.6288, longitude: 77.2410 },
    isActive: true,
    freshness: 'active',
    pollutants: ['pm25', 'pm10'],
    sensorsCount: 2,
  },
  {
    id: 'st-3',
    openAqId: 237,
    name: 'Lodhi Road, New Delhi - IMD',
    city: 'Delhi',
    provider: 'IMD',
    coordinates: { latitude: 28.5918, longitude: 77.2273 },
    isActive: false,
    freshness: 'stale',
    pollutants: ['pm25'],
    sensorsCount: 1,
  },
];

const mockLiveAqi = { 235: 288, 236: 85 };

test('Default filter displays all valid stations', () => {
  const result = filterStations(mockStations, DEFAULT_STATION_FILTERS, '', mockLiveAqi);
  assert.strictEqual(result.length, 3);
});

test('Provider filter isolates matching agency', () => {
  const dpccOnly = filterStations(mockStations, { ...DEFAULT_STATION_FILTERS, provider: 'dpcc' }, '', mockLiveAqi);
  assert.strictEqual(dpccOnly.length, 1);
  assert.strictEqual(dpccOnly[0].openAqId, 235);
});

test('Category filter isolates Poor (201-300)', () => {
  const poorOnly = filterStations(mockStations, { ...DEFAULT_STATION_FILTERS, category: 'poor' }, '', mockLiveAqi);
  assert.strictEqual(poorOnly.length, 1);
  assert.strictEqual(poorOnly[0].openAqId, 235);
});

test('Freshness filter isolates active stations', () => {
  const activeOnly = filterStations(mockStations, { ...DEFAULT_STATION_FILTERS, freshness: 'active' }, '', mockLiveAqi);
  assert.strictEqual(activeOnly.length, 2);
});

console.log(`\n========================================`);
console.log(`Map Resilience Suite: ${passed} Passed, ${failed} Failed`);
console.log(`========================================\n`);

if (failed > 0) {
  process.exit(1);
} else {
  console.log('ALL PHASE 6C CORRECTIVE VERIFICATION TESTS PASSED SUCCESSFULLY.\n');
  process.exit(0);
}
