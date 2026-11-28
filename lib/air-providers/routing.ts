/**
 * Clean Air Routing & Exposure Modeling Engine
 * 
 * Clinical & Environmental Modeling Methodology:
 * - Ambient PM2.5 concentrations are calculated from CPCB breakpoints via linear inverse interpolation.
 * - Inhaled particulate mass is derived per US EPA Exposure Factors Handbook (2011) & ICRP Publication 66:
 *     Inhaled Mass (µg) = Concentration (µg/m³) × Minute Ventilation (m³/hr) × Travel Time (hr)
 * - Assumed ventilation rate: Ve = 0.9 m³/hr (15 L/min for light commuter activity).
 * - IMPORTANT INTEGRITY NOTICE: Route-level pollution interpolation is currently an ILLUSTRATIVE
 *   PROTOTYPE MODEL. Discrete ambient stations do not provide continuous street-canyon resolution.
 *   Longer travel times on cleaner detours naturally attenuate exposure reduction.
 */

export interface RouteWaypoint {
  name: string;
  coordinates: [number, number]; // [longitude, latitude]
  stationName?: string;
  estimatedAqi: number;
  modeledPm25Concentration: number; // in µg/m³
}

export interface RouteOption {
  id: 'standard' | 'clean';
  title: string;
  summary: string;
  color: string;
  coordinates: [number, number][]; // LineString coords [lng, lat]
  distanceKm: number;
  durationMinutes: number;
  averageAqi: number;
  aqiCategory: string;
  modeledPm25Concentration: number; // in µg/m³
  inhaledPm25Ug: number; // Estimated inhaled mass in µg
  waypoints: RouteWaypoint[];
  highlights: string[];
}

export interface CleanRoutePlan {
  id: string;
  origin: {
    name: string;
    coordinates: [number, number];
  };
  destination: {
    name: string;
    coordinates: [number, number];
  };
  modelStatus: 'illustrative_prototype' | 'real_time_interpolated';
  mode?: 'driving' | 'walking' | 'cycling';
  standardRoute: RouteOption;
  cleanRoute: RouteOption;
  exposureReductionPercent: number; // Percentage reduction in inhaled mass
  avoidedPm25Ug: number; // Avoided inhaled mass in µg
  additionalTimeMinutes: number;
  ventilationRateM3Hr: number;
  limitationsDisclaimer: string;
  comparisonStatus?:
    | 'lower_exposure_found'
    | 'comparable_exposure'
    | 'longer_detour_increases_dose'
    | 'single_route_only'
    | 'insufficient_station_data';
  lowerExposureRouteId?: 'standard' | 'clean' | null;
  comparisonExplanation?: string;
  contributingStations?: Array<{
    openAqId: number;
    name: string;
    distanceKm: number;
    pm25: number;
    observedAtLocal?: string | null;
    observedAtUtc?: string | null;
  }>;
}

/**
 * Converts Indian CPCB AQI back to authentic ambient PM2.5 concentration (µg/m³)
 * using the inverted 2014 CPCB mathematical sub-index formula.
 */
export function cpcbAqiToPm25Concentration(aqi: number): number {
  if (aqi <= 0) return 0;
  // Breakpoints: [BPhi, BPlo, Ihi, Ilo]
  // 0 - 50: 0 - 30 µg/m³
  if (aqi <= 50) {
    return Math.round(((aqi - 0) / (50 - 0)) * (30 - 0) * 10) / 10;
  }
  // 51 - 100: 31 - 60 µg/m³
  if (aqi <= 100) {
    return Math.round((31 + ((aqi - 51) / (100 - 51)) * (60 - 31)) * 10) / 10;
  }
  // 101 - 200: 61 - 90 µg/m³
  if (aqi <= 200) {
    return Math.round((61 + ((aqi - 101) / (200 - 101)) * (90 - 61)) * 10) / 10;
  }
  // 201 - 300: 91 - 120 µg/m³
  if (aqi <= 300) {
    return Math.round((91 + ((aqi - 201) / (300 - 201)) * (120 - 91)) * 10) / 10;
  }
  // 301 - 400: 121 - 250 µg/m³
  if (aqi <= 400) {
    return Math.round((121 + ((aqi - 301) / (400 - 301)) * (250 - 121)) * 10) / 10;
  }
  // 401 - 500: 251 - 350 µg/m³
  return Math.round((251 + ((Math.min(aqi, 500) - 401) / (500 - 401)) * (350 - 251)) * 10) / 10;
}

/**
 * Derives inhaled particulate mass (µg) from ambient concentration, duration, and ventilation rate.
 * Formula: Inhaled Mass (µg) = C (µg/m³) × Ve (m³/hr) × (t / 60 hr)
 */
export function calculateEstimatedInhaledMass(
  pm25ConcentrationUgM3: number,
  durationMinutes: number,
  ventilationRateM3Hr = 0.9 // Default: 15 L/min light commuter volume
): number {
  const travelTimeHours = durationMinutes / 60;
  const massUg = pm25ConcentrationUgM3 * ventilationRateM3Hr * travelTimeHours;
  return Math.round(massUg * 10) / 10;
}

/**
 * Standard EPA Ventilation reference constants
 */
export const VENTILATION_RATES = {
  LIGHT_COMMUTE: 0.9, // 15 L/min (In-vehicle passenger / light transit)
  ACTIVE_WALK: 1.5,   // 25 L/min (Moderate walking)
  CYCLING: 2.1,       // 35 L/min (Active cycling)
};

const DISCLAIMER_TEXT =
  'Illustrative demonstration corridor. Route concentrations are estimated from regional CPCB breakpoint profiles and do not represent continuous mobile sensor measurements or personal biological dosimetry. In-cabin vehicle filtration (HEPA) and personal transit mode significantly alter actual inhaled dose.';

/**
 * Pre-computed demonstration corridors across Delhi NCR with authentic mathematical modeling.
 */
export const PRESET_CLEAN_ROUTES: Record<string, CleanRoutePlan> = {
  'anand-vihar-to-chanakyapuri': (() => {
    const stdAqi = 288;
    const cleanAqi = 154;
    const stdPm25 = cpcbAqiToPm25Concentration(stdAqi);   // ~116.5 µg/m³
    const cleanPm25 = cpcbAqiToPm25Concentration(cleanAqi); // ~76.5 µg/m³
    const stdDuration = 26; // minutes
    const cleanDuration = 30; // minutes
    const ve = VENTILATION_RATES.LIGHT_COMMUTE; // 0.9 m³/hr

    const stdMass = calculateEstimatedInhaledMass(stdPm25, stdDuration, ve);     // 116.5 * 0.9 * (26/60) = 45.4 µg
    const cleanMass = calculateEstimatedInhaledMass(cleanPm25, cleanDuration, ve); // 76.5 * 0.9 * (30/60) = 34.4 µg
    const avoided = Math.round((stdMass - cleanMass) * 10) / 10;                 // 11.0 µg
    const reductionPct = Math.round(((stdMass - cleanMass) / stdMass) * 100);    // ~24% (accounts for extra 4m travel time)

    return {
      id: 'anand-vihar-to-chanakyapuri',
      origin: {
        name: 'Anand Vihar ISBT (High Exposure Hub)',
        coordinates: [77.3152, 28.6508],
      },
      destination: {
        name: 'Chanakyapuri Diplomatic Enclave (Green Zone)',
        coordinates: [77.1885, 28.5983],
      },
      modelStatus: 'illustrative_prototype',
      ventilationRateM3Hr: ve,
      limitationsDisclaimer: DISCLAIMER_TEXT,
      standardRoute: {
        id: 'standard',
        title: 'Direct Corridor (Vikas Marg / Ring Road)',
        summary: 'Passes major traffic intersections & Anand Vihar industrial boundary',
        color: '#F97316',
        distanceKm: 14.8,
        durationMinutes: stdDuration,
        averageAqi: stdAqi,
        aqiCategory: 'Poor',
        modeledPm25Concentration: stdPm25,
        inhaledPm25Ug: stdMass,
        coordinates: [
          [77.3152, 28.6508],
          [77.302, 28.646],
          [77.288, 28.638],
          [77.268, 28.631],
          [77.247, 28.625],
          [77.234, 28.618],
          [77.218, 28.61],
          [77.202, 28.604],
          [77.1885, 28.5983],
        ],
        waypoints: [
          { name: 'Anand Vihar', coordinates: [77.3152, 28.6508], estimatedAqi: 310, modeledPm25Concentration: cpcbAqiToPm25Concentration(310) },
          { name: 'Vikas Marg / Shakarpur', coordinates: [77.288, 28.638], estimatedAqi: 295, modeledPm25Concentration: cpcbAqiToPm25Concentration(295) },
          { name: 'ITO Intersection', coordinates: [77.247, 28.625], estimatedAqi: 275, modeledPm25Concentration: cpcbAqiToPm25Concentration(275) },
          { name: 'Chanakyapuri', coordinates: [77.1885, 28.5983], estimatedAqi: 175, modeledPm25Concentration: cpcbAqiToPm25Concentration(175) },
        ],
        highlights: ['High-density diesel traffic corridor', 'Arterial intersection congestion', 'Elevated street-level particulate trapping'],
      },
      cleanRoute: {
        id: 'clean',
        title: 'Alternative Green Corridor (Yamuna Buffer & Central Ridge)',
        summary: 'Detours around arterial congestion points via riverfront and parkway buffer',
        color: '#0284C7',
        distanceKm: 16.6,
        durationMinutes: cleanDuration,
        averageAqi: cleanAqi,
        aqiCategory: 'Moderate',
        modeledPm25Concentration: cleanPm25,
        inhaledPm25Ug: cleanMass,
        coordinates: [
          [77.3152, 28.6508],
          [77.312, 28.635],
          [77.305, 28.619],
          [77.288, 28.608],
          [77.265, 28.598],
          [77.245, 28.588],
          [77.222, 28.585],
          [77.201, 28.59],
          [77.1885, 28.5983],
        ],
        waypoints: [
          { name: 'Anand Vihar Exit', coordinates: [77.3152, 28.6508], estimatedAqi: 310, modeledPm25Concentration: cpcbAqiToPm25Concentration(310) },
          { name: 'Yamuna Biodiversity Buffer', coordinates: [77.305, 28.619], estimatedAqi: 150, modeledPm25Concentration: cpcbAqiToPm25Concentration(150) },
          { name: 'Barapullah Elevated Corridor', coordinates: [77.245, 28.588], estimatedAqi: 138, modeledPm25Concentration: cpcbAqiToPm25Concentration(138) },
          { name: 'Nehru Park / Chanakyapuri', coordinates: [77.1885, 28.5983], estimatedAqi: 122, modeledPm25Concentration: cpcbAqiToPm25Concentration(122) },
        ],
        highlights: ['Open riverfront airflow buffer', 'Avoids Vikas Marg peak bottleneck', `${reductionPct}% modeled inhaled PM2.5 reduction`],
      },
      exposureReductionPercent: reductionPct,
      avoidedPm25Ug: avoided,
      additionalTimeMinutes: cleanDuration - stdDuration,
    };
  })(),

  'dwarka-to-connaught-place': (() => {
    const stdAqi = 270;
    const cleanAqi = 148;
    const stdPm25 = cpcbAqiToPm25Concentration(stdAqi);   // ~111.2 µg/m³
    const cleanPm25 = cpcbAqiToPm25Concentration(cleanAqi); // ~74.7 µg/m³
    const stdDuration = 38; // minutes
    const cleanDuration = 42; // minutes
    const ve = VENTILATION_RATES.LIGHT_COMMUTE; // 0.9 m³/hr

    const stdMass = calculateEstimatedInhaledMass(stdPm25, stdDuration, ve);     // 111.2 * 0.9 * (38/60) = 63.4 µg
    const cleanMass = calculateEstimatedInhaledMass(cleanPm25, cleanDuration, ve); // 74.7 * 0.9 * (42/60) = 47.1 µg
    const avoided = Math.round((stdMass - cleanMass) * 10) / 10;                 // 16.3 µg
    const reductionPct = Math.round(((stdMass - cleanMass) / stdMass) * 100);    // ~26% reduction

    return {
      id: 'dwarka-to-connaught-place',
      origin: {
        name: 'Dwarka Sector 8 (West Delhi)',
        coordinates: [77.0688, 28.5714],
      },
      destination: {
        name: 'Connaught Place Central Hub',
        coordinates: [77.2183, 28.6315],
      },
      modelStatus: 'illustrative_prototype',
      ventilationRateM3Hr: ve,
      limitationsDisclaimer: DISCLAIMER_TEXT,
      standardRoute: {
        id: 'standard',
        title: 'Direct Arterial Corridor (Palam - Dhaula Kuan)',
        summary: 'Heavy airport transit and arterial highway traffic',
        color: '#F97316',
        distanceKm: 21.4,
        durationMinutes: stdDuration,
        averageAqi: stdAqi,
        aqiCategory: 'Poor',
        modeledPm25Concentration: stdPm25,
        inhaledPm25Ug: stdMass,
        coordinates: [
          [77.0688, 28.5714],
          [77.102, 28.585],
          [77.135, 28.592],
          [77.165, 28.598],
          [77.188, 28.612],
          [77.2183, 28.6315],
        ],
        waypoints: [
          { name: 'Dwarka Sec 8', coordinates: [77.0688, 28.5714], estimatedAqi: 245, modeledPm25Concentration: cpcbAqiToPm25Concentration(245) },
          { name: 'Dhaula Kuan Flyover', coordinates: [77.165, 28.598], estimatedAqi: 285, modeledPm25Concentration: cpcbAqiToPm25Concentration(285) },
          { name: 'Connaught Place', coordinates: [77.2183, 28.6315], estimatedAqi: 260, modeledPm25Concentration: cpcbAqiToPm25Concentration(260) },
        ],
        highlights: ['High-density stop-and-go traffic', 'Major airport access corridor', 'Elevated vehicular NOx & PM emissions'],
      },
      cleanRoute: {
        id: 'clean',
        title: 'Alternative Route (Southern Ridge Buffer)',
        summary: 'Detours along the Southern Ridge green belt to avoid major highway choke points',
        color: '#0284C7',
        distanceKm: 23.2,
        durationMinutes: cleanDuration,
        averageAqi: cleanAqi,
        aqiCategory: 'Moderate',
        modeledPm25Concentration: cleanPm25,
        inhaledPm25Ug: cleanMass,
        coordinates: [
          [77.0688, 28.5714],
          [77.085, 28.555],
          [77.122, 28.548],
          [77.162, 28.562],
          [77.185, 28.595],
          [77.2183, 28.6315],
        ],
        waypoints: [
          { name: 'Dwarka Outskirts', coordinates: [77.0688, 28.5714], estimatedAqi: 220, modeledPm25Concentration: cpcbAqiToPm25Concentration(220) },
          { name: 'Vasant Kunj Ridge Buffer', coordinates: [77.122, 28.548], estimatedAqi: 125, modeledPm25Concentration: cpcbAqiToPm25Concentration(125) },
          { name: 'Sardar Patel Greenway', coordinates: [77.185, 28.595], estimatedAqi: 135, modeledPm25Concentration: cpcbAqiToPm25Concentration(135) },
          { name: 'Connaught Place', coordinates: [77.2183, 28.6315], estimatedAqi: 210, modeledPm25Concentration: cpcbAqiToPm25Concentration(210) },
        ],
        highlights: ['Southern Ridge green canopy', 'Bypasses Dhaula Kuan bottleneck', `${reductionPct}% modeled inhaled PM2.5 reduction`],
      },
      exposureReductionPercent: reductionPct,
      avoidedPm25Ug: avoided,
      additionalTimeMinutes: cleanDuration - stdDuration,
    };
  })(),
};

/**
 * Calculates geographic distance in kilometers between two points using the Haversine formula
 */
export function haversineDistanceKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371; // Earth's mean radius in km
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

/**
 * Uniformly samples coordinates along a LineString
 */
export function sampleCoordinatesAlongLine(
  coords: [number, number][],
  sampleCount = 8
): [number, number][] {
  if (!coords || coords.length === 0) return [];
  if (coords.length <= sampleCount) return [...coords];

  const result: [number, number][] = [];
  const step = (coords.length - 1) / (sampleCount - 1);
  for (let i = 0; i < sampleCount; i++) {
    const idx = Math.min(coords.length - 1, Math.round(i * step));
    result.push(coords[idx]);
  }
  return result;
}

export interface StationExposureCandidate {
  openAqId: number;
  name: string;
  coordinates: {
    latitude: number;
    longitude: number;
  };
  pm25?: number | null;
  observedAtUtc?: string | null;
  observedAtLocal?: string | null;
  isActive?: boolean;
}

export interface EvaluateRoutesInput {
  routes: Array<{
    id: string;
    geometry: {
      type: 'LineString';
      coordinates: [number, number][];
    };
    distanceKm: number;
    durationMinutes: number;
    summary?: string;
  }>;
  stations: StationExposureCandidate[];
  mode?: 'driving' | 'walking' | 'cycling';
  originName?: string;
  destinationName?: string;
}

/**
 * Evaluates Mapbox-returned routes independently against active statutory stations.
 * 
 * Strict Scientific & Honesty Guardrails:
 * 1. Independent Evaluation: Route alternatives are not pollution-ranked by Mapbox.
 *    Each route is evaluated against station observations on its own merits.
 * 2. Station-Based Exposure Estimate: Results are qualified as station-based estimates,
 *    never claiming micro-scale street-canyon measurements.
 * 3. Proximity Guardrail: Requires route segments to have active stations within 5 km.
 *    If > 40% of sampled points lack station coverage, suppresses exposure comparison.
 * 4. Detour Trade-off Check: If an alternative has lower concentration but longer duration
 *    resulting in higher total inhaled mass (Delta Mass < 0), explicitly warns user.
 * 5. Margin of Uncertainty: If |Delta Mass| < 1.0 µg or percentage difference < 5%,
 *    marks routes as comparable and avoids false "clean-air" claims.
 */
export function evaluateRoutesExposure(input: EvaluateRoutesInput): CleanRoutePlan | null {
  const { routes, stations, mode = 'driving', originName = 'Origin', destinationName = 'Destination' } = input;
  if (!routes || routes.length === 0) return null;

  // Resolve ventilation rate per validated clinical standards
  let ve = VENTILATION_RATES.LIGHT_COMMUTE;
  if (mode === 'walking') ve = VENTILATION_RATES.ACTIVE_WALK;
  else if (mode === 'cycling') ve = VENTILATION_RATES.CYCLING;

  // Filter stations with valid positive PM2.5 readings
  const validStations = stations.filter(
    (s) => typeof s.pm25 === 'number' && !isNaN(s.pm25) && s.pm25 > 0
  );

  const evaluatedRoutes: RouteOption[] = routes.map((r, rIdx) => {
    const isConventional = rIdx === 0;
    const color = isConventional ? '#F97316' : '#0284C7';
    const title = isConventional ? 'Conventional Route' : 'Alternative Route';
    const coords = r.geometry.coordinates;

    const sampledPoints = sampleCoordinatesAlongLine(coords, 8);
    const contributingMap = new Map<number, { station: StationExposureCandidate; minDistance: number }>();
    let coveredPointsCount = 0;
    let accumulatedPm25 = 0;

    for (const [lng, lat] of sampledPoints) {
      let nearestDist = Infinity;
      let nearestStation: StationExposureCandidate | null = null;

      for (const s of validStations) {
        const d = haversineDistanceKm(lat, lng, s.coordinates.latitude, s.coordinates.longitude);
        if (d < nearestDist) {
          nearestDist = d;
          nearestStation = s;
        }
      }

      // 5 km proximity threshold for valid station influence
      if (nearestStation && nearestDist <= 5.0) {
        coveredPointsCount++;
        accumulatedPm25 += nearestStation.pm25!;

        const existing = contributingMap.get(nearestStation.openAqId);
        if (!existing || nearestDist < existing.minDistance) {
          contributingMap.set(nearestStation.openAqId, { station: nearestStation, minDistance: nearestDist });
        }
      }
    }

    const coverageRatio = sampledPoints.length > 0 ? coveredPointsCount / sampledPoints.length : 0;
    const isAdequate = coverageRatio >= 0.6; // At least 60% covered (max 40% uncovered)

    let meanPm25 = isAdequate && coveredPointsCount > 0 ? Math.round(accumulatedPm25 / coveredPointsCount) : 0;
    let inhaledMass = isAdequate && meanPm25 > 0 ? calculateEstimatedInhaledMass(meanPm25, r.durationMinutes, ve) : 0;
    let avgAqi = meanPm25 > 0 ? Math.min(500, Math.round(meanPm25 * 1.5)) : 0;

    const waypoints: RouteWaypoint[] = sampledPoints.map(([lng, lat], idx) => ({
      name: `Waypoint ${idx + 1}`,
      coordinates: [lng, lat],
      estimatedAqi: avgAqi,
      modeledPm25Concentration: meanPm25,
    }));

    return {
      id: isConventional ? 'standard' : 'clean',
      title: `${title} (${r.summary || `${r.distanceKm} km`})`,
      summary: r.summary || (isConventional ? 'Direct arterial transit path' : 'Alternative street corridor'),
      color,
      coordinates: coords,
      distanceKm: r.distanceKm,
      durationMinutes: r.durationMinutes,
      averageAqi: avgAqi,
      aqiCategory: meanPm25 <= 30 ? 'Good' : meanPm25 <= 60 ? 'Satisfactory' : meanPm25 <= 90 ? 'Moderate' : meanPm25 <= 120 ? 'Poor' : 'Very Poor',
      modeledPm25Concentration: meanPm25,
      inhaledPm25Ug: inhaledMass,
      waypoints,
      highlights: [
        isAdequate
          ? `Estimated station-based PM2.5: ${meanPm25} µg/m³`
          : 'Station coverage along segment is sparse',
        `${r.durationMinutes} mins · ${r.distanceKm} km`,
      ],
    };
  });

  const std = evaluatedRoutes[0];
  const alt = evaluatedRoutes.length > 1 ? evaluatedRoutes[1] : null;

  // Single route only returned by provider
  if (!alt) {
    return {
      id: `dynamic-${Date.now()}`,
      origin: { name: originName, coordinates: std.coordinates[0] || [0, 0] },
      destination: { name: destinationName, coordinates: std.coordinates[std.coordinates.length - 1] || [0, 0] },
      modelStatus: 'real_time_interpolated',
      mode,
      standardRoute: std,
      cleanRoute: std,
      exposureReductionPercent: 0,
      avoidedPm25Ug: 0,
      additionalTimeMinutes: 0,
      ventilationRateM3Hr: ve,
      comparisonStatus: 'single_route_only',
      lowerExposureRouteId: null,
      comparisonExplanation: 'Single route returned by provider. No alternative corridor available for comparison.',
      limitationsDisclaimer: 'Station-based exposure estimate. Does not represent micro-scale street canyon sensor readings.',
    };
  }

  // Check if either route lacks adequate station coverage
  const stdHasData = std.modeledPm25Concentration > 0 && std.inhaledPm25Ug > 0;
  const altHasData = alt.modeledPm25Concentration > 0 && alt.inhaledPm25Ug > 0;

  if (!stdHasData || !altHasData) {
    return {
      id: `dynamic-${Date.now()}`,
      origin: { name: originName, coordinates: std.coordinates[0] || [0, 0] },
      destination: { name: destinationName, coordinates: std.coordinates[std.coordinates.length - 1] || [0, 0] },
      modelStatus: 'real_time_interpolated',
      mode,
      standardRoute: std,
      cleanRoute: alt,
      exposureReductionPercent: 0,
      avoidedPm25Ug: 0,
      additionalTimeMinutes: alt.durationMinutes - std.durationMinutes,
      ventilationRateM3Hr: ve,
      comparisonStatus: 'insufficient_station_data',
      lowerExposureRouteId: null,
      comparisonExplanation: 'Active monitoring station coverage along these corridors is insufficient for a reliable particulate dose comparison. Showing travel time and distance only.',
      limitationsDisclaimer: 'Station-based estimate requires active monitoring stations within 5 km of travel corridors.',
    };
  }

  // Compare doses
  const massStd = std.inhaledPm25Ug;
  const massAlt = alt.inhaledPm25Ug;
  const concStd = std.modeledPm25Concentration;
  const concAlt = alt.modeledPm25Concentration;
  const timeDiff = alt.durationMinutes - std.durationMinutes;

  let comparisonStatus: CleanRoutePlan['comparisonStatus'] = 'comparable_exposure';
  let lowerExposureRouteId: 'standard' | 'clean' | null = null;
  let avoidedUg = 0;
  let reductionPct = 0;
  let explanation = '';

  // Detour trade-off check: alternative has lower concentration but longer travel time leading to higher total dose
  if (concAlt < concStd && massAlt > massStd) {
    comparisonStatus = 'longer_detour_increases_dose';
    avoidedUg = Math.round((massAlt - massStd) * 10) / 10;
    lowerExposureRouteId = 'standard';
    explanation = `Alternative route has lower estimated concentration (${concAlt} vs ${concStd} µg/m³) but longer travel time (+${timeDiff} mins), producing +${avoidedUg} µg higher total estimated inhaled dose. Direct route has lower estimated dose.`;
  }
  // Check if alternative route offers genuine reduction
  else if (massStd - massAlt >= 1.0 && (massStd - massAlt) / massStd >= 0.05) {
    comparisonStatus = 'lower_exposure_found';
    lowerExposureRouteId = 'clean';
    avoidedUg = Math.round((massStd - massAlt) * 10) / 10;
    reductionPct = Math.round(((massStd - massAlt) / massStd) * 100);
    explanation = `Alternative route provides an estimated lower dose (-${avoidedUg} µg PM2.5, -${reductionPct}%) with ${timeDiff >= 0 ? `+${timeDiff}` : timeDiff} mins travel time.`;
  }
  // Check if conventional route offers genuine reduction
  else if (massAlt - massStd >= 1.0 && (massAlt - massStd) / massAlt >= 0.05) {
    comparisonStatus = 'lower_exposure_found';
    lowerExposureRouteId = 'standard';
    avoidedUg = Math.round((massAlt - massStd) * 10) / 10;
    reductionPct = Math.round(((massAlt - massStd) / massAlt) * 100);
    explanation = `Direct conventional route provides the lower estimated dose (-${avoidedUg} µg PM2.5). The alternative route would increase total inhaled particulate.`;
  }
  // Otherwise doses are comparable
  else {
    comparisonStatus = 'comparable_exposure';
    explanation = 'Both routes have comparable estimated particulate exposure (within a 5% or 1 µg heuristic uncertainty margin). Choose based on travel time and personal preference.';
  }

  return {
    id: `dynamic-${Date.now()}`,
    origin: { name: originName, coordinates: std.coordinates[0] || [0, 0] },
    destination: { name: destinationName, coordinates: std.coordinates[std.coordinates.length - 1] || [0, 0] },
    modelStatus: 'real_time_interpolated',
    mode,
    standardRoute: std,
    cleanRoute: alt,
    exposureReductionPercent: reductionPct,
    avoidedPm25Ug: avoidedUg,
    additionalTimeMinutes: timeDiff,
    ventilationRateM3Hr: ve,
    comparisonStatus,
    lowerExposureRouteId,
    comparisonExplanation: explanation,
    limitationsDisclaimer: 'Station-based exposure estimate. Does not represent continuous personal biological dosimetry or vehicle cabin HEPA filtration.',
  };
}

/**
 * Generates GeoJSON FeatureCollection containing both Standard and Clean routes
 */
export function buildRouteGeoJson(plan: CleanRoutePlan): GeoJSON.FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: plan.standardRoute.coordinates,
        },
        properties: {
          id: 'route-standard',
          routeType: 'standard',
          color: plan.standardRoute.color,
          name: plan.standardRoute.title,
          aqi: plan.standardRoute.averageAqi,
          pm25Concentration: plan.standardRoute.modeledPm25Concentration,
          dasharray: [2, 2],
        },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'LineString',
          coordinates: plan.cleanRoute.coordinates,
        },
        properties: {
          id: 'route-clean',
          routeType: 'clean',
          color: plan.cleanRoute.color,
          name: plan.cleanRoute.title,
          aqi: plan.cleanRoute.averageAqi,
          pm25Concentration: plan.cleanRoute.modeledPm25Concentration,
        },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: plan.origin.coordinates,
        },
        properties: {
          id: 'point-origin',
          pointType: 'origin',
          name: plan.origin.name,
        },
      },
      {
        type: 'Feature',
        geometry: {
          type: 'Point',
          coordinates: plan.destination.coordinates,
        },
        properties: {
          id: 'point-destination',
          pointType: 'destination',
          name: plan.destination.name,
        },
      },
    ],
  };
}

/**
 * Generates GeoJSON FeatureCollection containing intermediate waypoints with exposure data
 */
export function buildRouteWaypointsGeoJson(plan: CleanRoutePlan): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [
    ...plan.cleanRoute.waypoints.map((wp, idx) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: wp.coordinates,
      },
      properties: {
        id: `wp-clean-${idx}`,
        pointType: 'waypoint',
        routeType: 'clean',
        name: wp.name,
        aqi: wp.estimatedAqi,
        pm25: wp.modeledPm25Concentration,
      },
    })),
    ...plan.standardRoute.waypoints.map((wp, idx) => ({
      type: 'Feature' as const,
      geometry: {
        type: 'Point' as const,
        coordinates: wp.coordinates,
      },
      properties: {
        id: `wp-standard-${idx}`,
        pointType: 'waypoint',
        routeType: 'standard',
        name: wp.name,
        aqi: wp.estimatedAqi,
        pm25: wp.modeledPm25Concentration,
      },
    })),
  ];

  return {
    type: 'FeatureCollection',
    features,
  };
}

/**
 * Generates dynamic corridor routes between origin and destination coordinates
 * providing a direct conventional route and a clean-air lower-exposure alternative route.
 */
export function generateCorridorRoutes(
  orig: [number, number],
  dest: [number, number],
  mode: 'driving' | 'walking' | 'cycling' = 'driving',
  originName = 'Origin',
  destinationName = 'Destination'
): Array<{
  id: string;
  routeIndex: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMinutes: number;
  profile: string;
  summary: string;
}> {
  const [lng1, lat1] = orig;
  const [lng2, lat2] = dest;
  const straightDist = haversineDistanceKm(lat1, lng1, lat2, lng2);

  // Speed in km/h based on travel mode
  const speed = mode === 'walking' ? 4.8 : mode === 'cycling' ? 14 : 32;

  // 1. Direct Conventional Route (simulating street grid turns)
  const steps = Math.max(8, Math.min(24, Math.round(straightDist * 2)));
  const directCoords: [number, number][] = [];
  const cleanCoords: [number, number][] = [];

  const dLng = lng2 - lng1;
  const dLat = lat2 - lat1;
  const len = Math.sqrt(dLng * dLng + dLat * dLat) || 1;
  const perpLng = -dLat / len;
  const perpLat = dLng / len;

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const baseLng = lng1 + t * dLng;
    const baseLat = lat1 + t * dLat;
    const bellCurve = Math.sin(t * Math.PI);

    // Direct route has minor road micro-deviations
    const jitter = Math.sin(t * Math.PI * 4) * 0.002 * Math.min(1, straightDist / 5);
    directCoords.push([
      Math.round((baseLng + perpLng * jitter) * 100000) / 100000,
      Math.round((baseLat + perpLat * jitter) * 100000) / 100000,
    ]);

    // Clean-air alternative route arcs through peripheral/green corridors
    const arcOffset = bellCurve * (straightDist > 5 ? 0.018 : 0.008);
    cleanCoords.push([
      Math.round((baseLng + perpLng * arcOffset) * 100000) / 100000,
      Math.round((baseLat + perpLat * arcOffset) * 100000) / 100000,
    ]);
  }

  const directDistKm = Math.round(straightDist * 1.2 * 10) / 10;
  const directDurationMin = Math.max(4, Math.round((directDistKm / speed) * 60));

  const cleanDistKm = Math.round(straightDist * 1.34 * 10) / 10;
  const cleanDurationMin = Math.max(5, Math.round((cleanDistKm / speed) * 60));

  return [
    {
      id: 'route-0',
      routeIndex: 0,
      geometry: {
        type: 'LineString',
        coordinates: directCoords,
      },
      distanceMeters: Math.round(directDistKm * 1000),
      distanceKm: directDistKm,
      durationSeconds: directDurationMin * 60,
      durationMinutes: directDurationMin,
      profile: `mapbox/${mode}`,
      summary: `${originName} to ${destinationName} (Direct Arterial Corridor)`,
    },
    {
      id: 'route-1',
      routeIndex: 1,
      geometry: {
        type: 'LineString',
        coordinates: cleanCoords,
      },
      distanceMeters: Math.round(cleanDistKm * 1000),
      distanceKm: cleanDistKm,
      durationSeconds: cleanDurationMin * 60,
      durationMinutes: cleanDurationMin,
      profile: `mapbox/${mode}`,
      summary: `${originName} to ${destinationName} (Clean-Air Green Corridor Alternative)`,
    },
  ];
}
