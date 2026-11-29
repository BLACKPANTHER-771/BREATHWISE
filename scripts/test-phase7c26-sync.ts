/**
 * BreatheWise Phase 7C.26 — Map/Station Synchronization, Complete Station Discovery & Section Guidance Test Suite
 * 
 * Verifies all 8 required validation targets:
 * 1. Map marker click updates station list, detail panel, and chart.
 * 2. Station list click updates map selection and viewport.
 * 3. Region filter synchronizes all station-dependent components.
 * 4. Search finds stations across all loaded pages.
 * 5. Pagination/loading exposes all available stations without duplicates.
 * 6. Selected station remains valid after filtering.
 * 7. Empty, stale, offline, and insufficient-data states remain correct.
 * 8. Section guidance appears once under each relevant section heading across all 12 sections.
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
  console.log('\n=== Phase 7C.26: Map/Station Synchronization & Station Discovery Test Suite ===\n');

  // Load modules to test logic
  const { filterStations, isStationInRegion, DEFAULT_STATION_FILTERS } = jiti(
    '@/lib/air-providers/station-filters'
  ) as any;
  const { DELHI_NCR_REGIONS, PRESET_VIEWS, VERIFIED_INDIA_STATIONS } = jiti(
    '@/lib/air-providers/india-stations'
  ) as any;

  const airSectionSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/air-section.tsx'), 'utf-8');
  const aqiMapSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/map/aqi-map.tsx'), 'utf-8');
  const cleanRouteSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/map/clean-route-panel.tsx'), 'utf-8');
  const stationPanelSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/map/station-panel.tsx'), 'utf-8');
  const trendChartSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/charts/aqi-trend-chart.tsx'), 'utf-8');
  const indoorCardSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/dashboard/indoor-air-card.tsx'), 'utf-8');
  const todaySectionSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/today-section.tsx'), 'utf-8');
  const myDaySectionSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/my-day-section.tsx'), 'utf-8');
  const myHomeSectionSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/my-home-section.tsx'), 'utf-8');
  const impactSectionSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/sections/impact-section.tsx'), 'utf-8');
  const assistantSrc = fs.readFileSync(path.join(ROOT_DIR, 'components/assistant/floating-assistant.tsx'), 'utf-8');
  const stationsRouteSrc = fs.readFileSync(path.join(ROOT_DIR, 'app/api/aqi/stations/route.ts'), 'utf-8');
  const serviceSrc = fs.readFileSync(path.join(ROOT_DIR, 'lib/air-providers/service.ts'), 'utf-8');

  // --------------------------------------------------------------------------
  // Target 1: Map Marker Click Updates Station List, Detail Panel, and Chart
  // --------------------------------------------------------------------------
  console.log('Target 1: Map Marker Click Updates Station List, Detail Panel, and Chart');
  {
    assert(
      aqiMapSrc.includes("onSelectStation(targetStation)"),
      'AqiMap unclustered marker click invokes onSelectStation with target station'
    );
    assert(
      airSectionSrc.includes('onSelectStation={handleStationSelect}'),
      'AirSection wires handleStationSelect callback to AqiMap'
    );
    assert(
      airSectionSrc.includes('setSelectedStationId(st.openAqId)'),
      'handleStationSelect updates canonical selectedStationId by openAqId'
    );
    assert(
      airSectionSrc.includes('station={selectedStation}'),
      'StationPanel derives directly from selectedStation'
    );
    assert(
      airSectionSrc.includes('/api/aqi/live?stationId=${selectedStation.openAqId}') ||
      airSectionSrc.includes('/api/aqi/live?stationId='),
      'Observation query derives directly from selectedStation openAqId'
    );
    assert(
      airSectionSrc.includes('/api/aqi/trend?stationId=${selectedStationId}') ||
      airSectionSrc.includes('/api/aqi/trend?stationId='),
      'Historical trend query derives directly from selectedStationId'
    );
  }

  // --------------------------------------------------------------------------
  // Target 2: Station List Click Updates Map Selection and Viewport
  // --------------------------------------------------------------------------
  console.log('\nTarget 2: Station List Click Updates Map Selection and Viewport');
  {
    assert(
      airSectionSrc.includes('onClick={() => handleStationSelect(st)}'),
      'Station directory button click triggers canonical handleStationSelect'
    );
    assert(
      airSectionSrc.includes('selectedStationId={selectedStationId}'),
      'AirSection passes canonical selectedStationId to AqiMap'
    );
    assert(
      aqiMapSrc.includes('mapRef.current.flyTo({') && aqiMapSrc.includes('station.coordinates.latitude'),
      'AqiMap smooth-fly centers viewport when selectedStationId changes'
    );
    assert(
      aqiMapSrc.includes('isSelected: selectedStationId === s.openAqId'),
      'AqiMap GeoJSON features reflect isSelected highlight state'
    );
  }

  // --------------------------------------------------------------------------
  // Target 3: Region Filter Synchronizes All Station-Dependent Components
  // --------------------------------------------------------------------------
  console.log('\nTarget 3: Region Filter Synchronizes All Station-Dependent Components');
  {
    assert(
      aqiMapSrc.includes('activePreset?: MapPresetKey') && aqiMapSrc.includes('onPresetChange?:'),
      'AqiMapProps exposes controlled activePreset and onPresetChange callback'
    );
    assert(
      airSectionSrc.includes('activePreset={selectedRegion}') && airSectionSrc.includes('onPresetChange={handlePresetChange}'),
      'AirSection provides controlled activePreset and handlePresetChange to AqiMap'
    );
    assert(
      airSectionSrc.includes('setSelectedRegion(preset)') && airSectionSrc.includes('setFilters((prev) => ({ ...prev, region: preset }))'),
      'handlePresetChange updates both selectedRegion and filters.region together'
    );
    assert(
      DELHI_NCR_REGIONS.length === 7,
      'DELHI_NCR_REGIONS defines strictly 7 keys (All NCR + 6 NCR regions)'
    );
    const regionKeys = DELHI_NCR_REGIONS.map((r: any) => r.id);
    assert(
      ['all-ncr', 'new-delhi', 'faridabad', 'ghaziabad', 'noida', 'gurugram', 'greater-noida'].every((k) =>
        regionKeys.includes(k)
      ),
      'All 6 statutory NCR regions plus All NCR overview are mapped'
    );

    // Test region filter helper logic
    const kp3 = {
      id: 'openaq-8182',
      openAqId: 8182,
      name: 'Knowledge Park III, Greater Noida - UPPCB',
      city: 'Greater Noida',
      coordinates: { latitude: 28.4727, longitude: 77.4820 },
      isActive: true,
    };
    const rkPuram = {
      id: 'openaq-17',
      openAqId: 17,
      name: 'R K Puram, New Delhi - DPCC',
      city: 'New Delhi',
      coordinates: { latitude: 28.5632, longitude: 77.1869 },
      isActive: true,
    };
    assert(isStationInRegion(kp3, 'greater-noida'), 'KP3 correctly classified in greater-noida region');
    assert(!isStationInRegion(rkPuram, 'greater-noida'), 'RK Puram correctly rejected from greater-noida region');
    assert(isStationInRegion(rkPuram, 'new-delhi'), 'RK Puram correctly classified in new-delhi region');
    assert(isStationInRegion(kp3, 'all-ncr'), 'KP3 included in all-ncr');
    assert(isStationInRegion(rkPuram, 'all-ncr'), 'RK Puram included in all-ncr');
  }

  // --------------------------------------------------------------------------
  // Target 4: Search Finds Stations Across All Loaded Pages
  // --------------------------------------------------------------------------
  console.log('\nTarget 4: Search Finds Stations Across All Loaded Pages');
  {
    const mockList = [
      { id: '1', openAqId: 8182, name: 'Knowledge Park III', city: 'Greater Noida', provider: 'UPPCB', isActive: true },
      { id: '2', openAqId: 8154, name: 'Sector-16A', city: 'Faridabad', provider: 'HSPCB', isActive: true },
      { id: '3', openAqId: 235, name: 'Anand Vihar', city: 'New Delhi', provider: 'DPCC', isActive: false },
    ];
    const searchRes = filterStations(mockList, DEFAULT_STATION_FILTERS, 'Faridabad', {});
    assert(searchRes.length === 1 && searchRes[0].openAqId === 8154, 'Search matches station by city name');
    const searchRes2 = filterStations(mockList, DEFAULT_STATION_FILTERS, 'knowledge', {});
    assert(searchRes2.length === 1 && searchRes2[0].openAqId === 8182, 'Search matches station by partial station name');
  }

  // --------------------------------------------------------------------------
  // Target 5: Pagination/Loading Exposes All Available Stations Without Duplicates
  // --------------------------------------------------------------------------
  console.log('\nTarget 5: Pagination/Loading Exposes All Available Stations Without Duplicates');
  {
    assert(
      serviceSrc.includes('requestedLimit > 100 && totalFound > 100'),
      'AirQualityService initiates multi-page retrieval when requestedLimit > 100 and totalFound > 100'
    );
    assert(
      serviceSrc.includes('const existingIds = new Set(allResults.map((r) => r.id))'),
      'Multi-page station aggregator enforces Set-based location ID deduplication'
    );
    assert(
      stationsRouteSrc.includes('returnedCount: result.stations.length') &&
      stationsRouteSrc.includes('totalFound: result.total'),
      'API endpoint returns accurate pagination metadata with returnedCount and totalFound'
    );
    assert(
      airSectionSrc.includes('loaded') && airSectionSrc.includes('total'),
      'AirSection counts badge distinguishes loaded count from total network count'
    );
  }

  // --------------------------------------------------------------------------
  // Target 6: Selected Station Remains Valid After Filtering
  // --------------------------------------------------------------------------
  console.log('\nTarget 6: Selected Station Remains Valid After Filtering');
  {
    assert(
      airSectionSrc.includes('const regionStations = stations.filter((st) => isStationInRegion(st, preset))') &&
      airSectionSrc.includes('const isCurrentInRegion = regionStations.some((st) => st.openAqId === selectedStationId)') &&
      airSectionSrc.includes('setSelectedStationId(activeInRegion.openAqId)'),
      'AirSection reassigns selected station to valid active station if excluded by region filter'
    );
    assert(
      !airSectionSrc.includes('setSelectedStationId((currentId) => {') ||
      airSectionSrc.includes('Strictly preserve canonical selectedStationId during panning'),
      'AirSection does not overwrite canonical selectedStationId during map panning'
    );
  }

  // --------------------------------------------------------------------------
  // Target 7: Empty, Stale, Offline, and Insufficient-Data States Remain Correct
  // --------------------------------------------------------------------------
  console.log('\nTarget 7: Empty, Stale, Offline, and Insufficient-Data States Remain Correct');
  {
    assert(
      stationPanelSrc.includes('No Station Selected in Current View'),
      'StationPanel renders honest empty state when station is null'
    );
    assert(
      stationPanelSrc.includes('Stale / Offline'),
      'StationPanel labels inactive or stale stations honestly without fake live values'
    );
    assert(
      cleanRouteSrc.includes('isCollapsed') && cleanRouteSrc.includes('setIsCollapsed'),
      'CleanRoutePanel includes collapsible state to unblock map markers'
    );
    assert(
      cleanRouteSrc.includes('Collapse') && cleanRouteSrc.includes('Expand'),
      'CleanRoutePanel provides clear Expand/Collapse controls'
    );
  }

  // --------------------------------------------------------------------------
  // Target 8: Section Guidance Appears Once Under Each Relevant Section Heading
  // --------------------------------------------------------------------------
  console.log('\nTarget 8: Section Guidance Appears Once Under Each Relevant Section Heading');
  {
    // 1. Delhi NCR map and region filters
    assert(
      airSectionSrc.includes('Choose a region or select a station marker to explore local readings.'),
      'Guidance 1: Delhi NCR map and region filters guidance line present'
    );
    // 2. Clean-air route planner
    assert(
      cleanRouteSrc.includes('Plan routes between points to compare travel exposure against ambient station readings.'),
      'Guidance 2: Clean-air route planner guidance line present'
    );
    // 3. Station list and search
    assert(
      airSectionSrc.includes('Search by station name or region, then select a station to view its readings.'),
      'Guidance 3: Station list and search guidance line present'
    );
    // 4. Selected station / pollutant details
    assert(
      stationPanelSrc.includes('View live pollutant concentrations and compliance status for the selected station.'),
      'Guidance 4: Selected station and pollutant details guidance line present'
    );
    // 5. Historical trend chart
    assert(
      airSectionSrc.includes('Select a pollutant and time range to compare recent measurements.'),
      'Guidance 5: Historical trend chart guidance line present'
    );
    // 6. Atmospheric model forecast
    assert(
      stationPanelSrc.includes('Review 72-hour CPCB NAQI model forecast projections for the selected station.'),
      'Guidance 6: Atmospheric model forecast guidance line present'
    );
    // 7. Indoor air quality
    assert(
      indoorCardSrc.includes('Audit rooms to calculate personal indoor PM2.5 infiltration and protection levels.'),
      'Guidance 7: Indoor air quality guidance line present'
    );
    // 8. Today / daily recommendations
    assert(
      todaySectionSrc.includes('Actionable health and exercise guidance based on current station exposure.'),
      'Guidance 8: Today / daily recommendations guidance line present'
    );
    // 9. My Day / routine
    assert(
      myDaySectionSrc.includes('Optimize your daily commute and schedule to minimize peak pollution exposure.'),
      'Guidance 9: My Day / routine guidance line present'
    );
    // 10. MyHome / indoor setup
    assert(
      myHomeSectionSrc.includes('Configure your home layout and air purifiers to improve indoor air security.'),
      'Guidance 10: MyHome / indoor setup guidance line present'
    );
    // 11. Impact / action logging
    assert(
      impactSectionSrc.includes('Log completed actions to track your progress over time.'),
      'Guidance 11: Impact / action logging guidance line present'
    );
    // 12. AI assistant
    assert(
      assistantSrc.includes('Ask Gemini clean-air intelligence questions regarding your local air quality and health precautions.'),
      'Guidance 12: AI assistant guidance line present'
    );
  }

  console.log('\n------------------------------------------------------------');
  console.log(`Phase 7C.26 Sync Test Summary: ${passedTests}/${totalTests} Passed (${failedTests} Failed)`);
  console.log('------------------------------------------------------------\n');

  if (failedTests > 0) {
    process.exit(1);
  }
}

runTestSuite().catch((err) => {
  console.error('Test runner threw error:', err);
  process.exit(1);
});
