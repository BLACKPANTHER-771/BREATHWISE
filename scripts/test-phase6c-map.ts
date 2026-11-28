/**
 * Test Suite: Phase 6C — Interactive Map, Photon Geocoding & Station Panel
 * Run with: npx ts-node scripts/test-phase6c-map.ts
 */

import { parsePhotonFeatures } from '../lib/air-providers/geocoding';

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

console.log('\n=== BreatheWise Phase 6C: Interactive Map & Geocoding Test Suite ===\n');

// 1. Photon Geocoding Feature Parsing Tests
console.log('--- Suite 1: Photon Geocoding Feature Parsing ---');

const mockPhotonFeatures = [
  {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [77.209, 28.6139] as [number, number],
    },
    properties: {
      osm_id: 123456,
      name: 'Connaught Place',
      city: 'New Delhi',
      state: 'Delhi',
      country: 'India',
    },
  },
  {
    type: 'Feature',
    geometry: {
      type: 'Point',
      coordinates: [-0.1276, 51.5074] as [number, number],
    },
    properties: {
      osm_id: 789012,
      name: 'London',
      country: 'United Kingdom',
    },
  },
];

const parsedResults = parsePhotonFeatures(mockPhotonFeatures as any);

assert(parsedResults.length === 2, 'Parsed exactly 2 valid features');
assert(parsedResults[0].id === 'osm-123456', 'Preserved OSM ID in result id');
assert(parsedResults[0].coordinates[0] === 77.209, 'Preserved longitude coordinate');
assert(parsedResults[0].coordinates[1] === 28.6139, 'Preserved latitude coordinate');
assert(
  parsedResults[0].label === 'Connaught Place, New Delhi, Delhi, India',
  'Formatted multi-tier location label correctly',
  `Received: ${parsedResults[0].label}`
);
assert(
  parsedResults[1].label === 'London, United Kingdom',
  'Formatted simplified location label correctly',
  `Received: ${parsedResults[1].label}`
);

// 2. Reject Malformed Geocoding Features
console.log('\n--- Suite 2: Malformed Geocoding Features Rejection ---');

const malformedFeatures = [
  {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [] }, // Non-point
    properties: { name: 'Invalid Polygon' },
  },
  {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [NaN, 28.5] }, // NaN coord
    properties: { name: 'NaN Coord' },
  },
  {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [77.2] }, // Incomplete coords
    properties: { name: 'Incomplete' },
  },
  {
    type: 'Feature',
    properties: { name: 'Missing Geometry' },
  },
];

const cleanedResults = parsePhotonFeatures(malformedFeatures as any);
assert(cleanedResults.length === 0, 'Rejected all malformed/non-Point features');

// 3. AQI Color Mapping & Status Tiers
console.log('\n--- Suite 3: CPCB AQI 6-Tier Color Logic ---');

function getAqiMarkerColor(aqi: number, isStale: boolean): string {
  if (isStale) return '#64748B';
  if (aqi <= 50) return '#10B981';
  if (aqi <= 100) return '#84CC16';
  if (aqi <= 200) return '#EAB308';
  if (aqi <= 300) return '#F97316';
  if (aqi <= 400) return '#EF4444';
  return '#7F1D1D';
}

assert(getAqiMarkerColor(25, false) === '#10B981', 'AQI 25 maps to Good (#10B981)');
assert(getAqiMarkerColor(75, false) === '#84CC16', 'AQI 75 maps to Satisfactory (#84CC16)');
assert(getAqiMarkerColor(150, false) === '#EAB308', 'AQI 150 maps to Moderate (#EAB308)');
assert(getAqiMarkerColor(250, false) === '#F97316', 'AQI 250 maps to Poor (#F97316)');
assert(getAqiMarkerColor(350, false) === '#EF4444', 'AQI 350 maps to Very Poor (#EF4444)');
assert(getAqiMarkerColor(450, false) === '#7F1D1D', 'AQI 450 maps to Severe (#7F1D1D)');
assert(getAqiMarkerColor(150, true) === '#64748B', 'Stale station maps to Neutral Gray (#64748B)');

// 4. GeoJSON Feature Generation for MapLibre
console.log('\n--- Suite 4: GeoJSON Feature Generation ---');

interface MockStation {
  id: string;
  openAqId: number;
  name: string;
  city: string;
  provider: string;
  coordinates: { latitude: number; longitude: number };
  isActive: boolean;
  freshness: 'active' | 'stale';
}

const mockStations: MockStation[] = [
  {
    id: 'openaq-235',
    openAqId: 235,
    name: 'Anand Vihar, Delhi',
    city: 'Delhi',
    provider: 'DPCC',
    coordinates: { latitude: 28.6508, longitude: 77.3152 },
    isActive: true,
    freshness: 'active',
  },
  {
    id: 'openaq-999',
    openAqId: 999,
    name: 'Decommissioned Site',
    city: 'Delhi',
    provider: 'CPCB',
    coordinates: { latitude: 28.6, longitude: 77.2 },
    isActive: false,
    freshness: 'stale',
  },
];

function generateStationGeoJson(stations: MockStation[], selectedId: number) {
  return {
    type: 'FeatureCollection',
    features: stations.map((s) => ({
      type: 'Feature',
      geometry: {
        type: 'Point',
        coordinates: [s.coordinates.longitude, s.coordinates.latitude],
      },
      properties: {
        id: s.id,
        openAqId: s.openAqId,
        name: s.name,
        color: getAqiMarkerColor(s.freshness === 'active' ? 180 : 0, s.freshness === 'stale'),
        isSelected: s.openAqId === selectedId,
      },
    })),
  };
}

const geojson = generateStationGeoJson(mockStations, 235);
assert(geojson.features.length === 2, 'Generated 2 GeoJSON features');
assert(geojson.features[0].geometry.coordinates[0] === 77.3152, 'GeoJSON longitude order is correct');
assert(geojson.features[0].geometry.coordinates[1] === 28.6508, 'GeoJSON latitude order is correct');
assert(geojson.features[0].properties.isSelected === true, 'Anand Vihar is marked as selected');
assert(geojson.features[1].properties.isSelected === false, 'Decommissioned site is not selected');
assert(geojson.features[1].properties.color === '#64748B', 'Stale site has neutral color');

console.log(`\n=== Test Results: ${passed} Passed, ${failed} Failed ===\n`);

if (failed > 0) {
  process.exit(1);
} else {
  console.log('ALL PHASE 6C TESTS PASSED SUCCESSFULLY.\n');
  process.exit(0);
}
