/**
 * Indian CPCB (Central Pollution Control Board) National Air Quality Index (NAQI)
 * Calculation Module
 *
 * Implemented per MoEFCC & CPCB NAQI technical guidelines:
 * - Linear interpolation formula: Ip = [(Ihi - Ilo) / (BPhi - BPlo)] * (Cp - BPlo) + Ilo
 * - Standard breakpoints for 8 criteria pollutants: PM2.5, PM10, NO2, SO2, CO, O3, NH3, Pb
 * - Minimum completeness criteria: AQI requires at least 3 pollutants, where at least one
 *   must be either PM2.5 or PM10.
 * - Overall AQI = max(sub-indices), dominant pollutant = pollutant with max sub-index.
 * - CPCB Categories:
 *     0 - 50:    Good
 *    51 - 100:   Satisfactory
 *   101 - 200:   Moderate
 *   201 - 300:   Poor
 *   301 - 400:   Very Poor
 *   401 - 500:   Severe
 *
 * Phase 7B.4 Alignment:
 * - Decimal-safe round-half-away-from-zero matching PostgreSQL round(numeric, scale).
 * - Concentration Normalization: PM2.5, PM10, NO2, SO2, O3 rounded to nearest integer.
 *   CO (in mg/m³) rounded to 1 decimal place (0.1 mg/m³).
 * - Continuous breakpoint boundary evaluation preventing decimal gaps.
 * - Deterministic tie-breaking order for dominant pollutant: ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3'].
 * - Valid AQI 0–50 maps to 'good'.
 * - Insufficient data maps to AQI 0 with 'insufficient-data' and dominant 'none'.
 */

export type AqiCategory =
  | 'good'
  | 'satisfactory'
  | 'moderate'
  | 'poor'
  | 'very-poor'
  | 'severe'
  | 'insufficient-data';

export interface PollutantBreakpoint {
  bplo: number;
  bphi: number;
  ilo: number;
  ihi: number;
}

export interface SubIndexResult {
  pollutant: string;
  concentration: number;
  unit: string;
  subIndex: number;
  category: AqiCategory;
}

export interface CpcbAqiResult {
  aqi: number;
  category: AqiCategory;
  dominantPollutant: string;
  subIndices: SubIndexResult[];
  status: 'valid' | 'insufficient_data';
  reason?: string;
  methodology: string;
}

// CPCB AQI Scale Index Breakpoints
export const AQI_RANGES = [
  { ilo: 0, ihi: 50, category: 'good' as AqiCategory },
  { ilo: 51, ihi: 100, category: 'satisfactory' as AqiCategory },
  { ilo: 101, ihi: 200, category: 'moderate' as AqiCategory },
  { ilo: 201, ihi: 300, category: 'poor' as AqiCategory },
  { ilo: 301, ihi: 400, category: 'very-poor' as AqiCategory },
  { ilo: 401, ihi: 500, category: 'severe' as AqiCategory },
];

// CPCB Pollutant Breakpoints (24-hr avg for particulate/gases, 8-hr for CO/O3)
// Units: PM2.5 (µg/m³), PM10 (µg/m³), NO2 (µg/m³), SO2 (µg/m³), CO (mg/m³), O3 (µg/m³)
export const CPCB_BREAKPOINTS: Record<string, PollutantBreakpoint[]> = {
  pm25: [
    { bplo: 0, bphi: 30, ilo: 0, ihi: 50 },
    { bplo: 31, bphi: 60, ilo: 51, ihi: 100 },
    { bplo: 61, bphi: 90, ilo: 101, ihi: 200 },
    { bplo: 91, bphi: 120, ilo: 201, ihi: 300 },
    { bplo: 121, bphi: 250, ilo: 301, ihi: 400 },
    { bplo: 251, bphi: 350, ilo: 401, ihi: 500 },
  ],
  pm10: [
    { bplo: 0, bphi: 50, ilo: 0, ihi: 50 },
    { bplo: 51, bphi: 100, ilo: 51, ihi: 100 },
    { bplo: 101, bphi: 250, ilo: 101, ihi: 200 },
    { bplo: 251, bphi: 350, ilo: 201, ihi: 300 },
    { bplo: 351, bphi: 430, ilo: 301, ihi: 400 },
    { bplo: 431, bphi: 500, ilo: 401, ihi: 500 },
  ],
  no2: [
    { bplo: 0, bphi: 40, ilo: 0, ihi: 50 },
    { bplo: 41, bphi: 80, ilo: 51, ihi: 100 },
    { bplo: 81, bphi: 180, ilo: 101, ihi: 200 },
    { bplo: 181, bphi: 280, ilo: 201, ihi: 300 },
    { bplo: 281, bphi: 400, ilo: 301, ihi: 400 },
    { bplo: 401, bphi: 500, ilo: 401, ihi: 500 },
  ],
  so2: [
    { bplo: 0, bphi: 40, ilo: 0, ihi: 50 },
    { bplo: 41, bphi: 80, ilo: 51, ihi: 100 },
    { bplo: 81, bphi: 380, ilo: 101, ihi: 200 },
    { bplo: 381, bphi: 800, ilo: 201, ihi: 300 },
    { bplo: 801, bphi: 1600, ilo: 301, ihi: 400 },
    { bplo: 1601, bphi: 2000, ilo: 401, ihi: 500 },
  ],
  // CO in mg/m³. Note: 1 ppm CO ≈ 1.145 mg/m³; 1 ppb CO ≈ 0.001145 mg/m³
  co: [
    { bplo: 0.0, bphi: 1.0, ilo: 0, ihi: 50 },
    { bplo: 1.1, bphi: 2.0, ilo: 51, ihi: 100 },
    { bplo: 2.1, bphi: 10.0, ilo: 101, ihi: 200 },
    { bplo: 10.1, bphi: 17.0, ilo: 201, ihi: 300 },
    { bplo: 17.1, bphi: 34.0, ilo: 301, ihi: 400 },
    { bplo: 34.1, bphi: 40.0, ilo: 401, ihi: 500 },
  ],
  o3: [
    { bplo: 0, bphi: 50, ilo: 0, ihi: 50 },
    { bplo: 51, bphi: 100, ilo: 51, ihi: 100 },
    { bplo: 101, bphi: 168, ilo: 101, ihi: 200 },
    { bplo: 169, bphi: 208, ilo: 201, ihi: 300 },
    { bplo: 209, bphi: 748, ilo: 301, ihi: 400 },
    { bplo: 749, bphi: 1000, ilo: 401, ihi: 500 },
  ],
};

export const CPCB_TIE_BREAK_ORDER: string[] = ['pm25', 'pm10', 'no2', 'so2', 'co', 'o3'];

export function getCategoryFromSubIndex(subIndex: number): AqiCategory {
  if (subIndex <= 50) return 'good';
  if (subIndex <= 100) return 'satisfactory';
  if (subIndex <= 200) return 'moderate';
  if (subIndex <= 300) return 'poor';
  if (subIndex <= 400) return 'very-poor';
  return 'severe';
}

/**
 * Decimal-safe round-half-away-from-zero matching PostgreSQL round(numeric, scale).
 * Eliminates IEEE 754 floating-point halfway mis-rounding (e.g., 1.15 rounding to 1.1 in JS).
 */
export function roundToDecimal(value: number, decimals: number = 0): number {
  if (!Number.isFinite(value)) return value;
  if (value === 0) return 0;
  const factor = Math.pow(10, decimals);
  const sign = value < 0 ? -1 : 1;
  const absVal = Math.abs(value);
  const scaled = absVal * factor;
  // 1e-11 epsilon resolves binary float representations slightly below exact halfway (e.g. 1.1499999999999999)
  const rounded = Math.floor(scaled + 0.5 + 1e-11);
  return sign * (rounded / factor);
}

/**
 * Normalizes pollutant concentration per official CPCB NAQI guidelines:
 * - PM2.5, PM10, NO2, SO2, O3: rounded off to nearest integer.
 * - CO (in mg/m³): rounded off to 1 decimal place (0.1 mg/m³).
 * Uses decimal-safe round-half-away-from-zero matching PostgreSQL round(numeric, scale).
 */
export function normalizeConcentration(pollutant: string, rawConc: number): number {
  const normKey = pollutant.toLowerCase().replace(/[\.\s_-]/g, '');
  if (normKey === 'co') {
    return roundToDecimal(rawConc, 1);
  }
  return roundToDecimal(rawConc, 0);
}

/**
 * Calculates a single pollutant sub-index using CPCB linear interpolation formula.
 * Normalizes decimal values to prevent unsupported interval gaps.
 * Uses decimal-safe rounding matching PostgreSQL round(numeric, scale).
 */
export function calculateSubIndex(
  pollutant: string,
  concentration: number,
  unit = 'µg/m³'
): SubIndexResult | null {
  const normKey = pollutant.toLowerCase().replace(/[\.\s_-]/g, '');
  let adjustedConcentration = concentration;

  // Convert unit if necessary
  if (normKey === 'co') {
    if (unit === 'µg/m³' || unit === 'ug/m3') {
      adjustedConcentration = concentration / 1000.0;
    } else if (unit === 'ppb') {
      adjustedConcentration = concentration * 0.001145; // ppb to mg/m3
    } else if (unit === 'ppm') {
      adjustedConcentration = concentration * 1.145;
    }
  } else if (normKey === 'no2' && unit === 'ppb') {
    adjustedConcentration = concentration * 1.88;
  } else if (normKey === 'so2' && unit === 'ppb') {
    adjustedConcentration = concentration * 2.62;
  } else if (normKey === 'o3' && unit === 'ppb') {
    adjustedConcentration = concentration * 1.96;
  }

  if (adjustedConcentration < 0 || !Number.isFinite(adjustedConcentration)) {
    return null;
  }

  // Apply CPCB official rounding normalization rule
  const normalizedConc = normalizeConcentration(normKey, adjustedConcentration);

  const bps = CPCB_BREAKPOINTS[normKey];
  if (!bps) return null;

  for (const bp of bps) {
    if (normalizedConc >= bp.bplo && normalizedConc <= bp.bphi) {
      const sub =
        ((bp.ihi - bp.ilo) / (bp.bphi - bp.bplo)) * (normalizedConc - bp.bplo) + bp.ilo;
      const rounded = roundToDecimal(sub, 0);
      return {
        pollutant,
        concentration,
        unit,
        subIndex: rounded,
        category: getCategoryFromSubIndex(rounded),
      };
    }
  }

  // Value exceeds highest breakpoint (Off the scale -> Severe 500 max)
  const lastBp = bps[bps.length - 1];
  if (normalizedConc > lastBp.bphi) {
    return {
      pollutant,
      concentration,
      unit,
      subIndex: 500,
      category: 'severe',
    };
  }

  return null;
}

/**
 * Calculates overall Indian CPCB AQI from a map of pollutant readings.
 * Enforces CPCB completeness rules:
 * - Minimum 3 valid pollutant sub-indices.
 * - At least one MUST be PM2.5 or PM10.
 * - If criteria fail: returns aqi = 0, category = 'insufficient-data', dominant = 'none'.
 * - If criteria pass: returns max sub-index (0..500) with category 0-50: 'good', etc.
 *   and applies deterministic tie-breaking for dominant pollutant.
 */
export function calculateCpcbAqi(
  measurements: Array<{ name: string; value: number; unit?: string }>
): CpcbAqiResult {
  const subIndices: SubIndexResult[] = [];

  for (const m of measurements) {
    const res = calculateSubIndex(m.name, m.value, m.unit || 'µg/m³');
    if (res !== null) {
      subIndices.push(res);
    }
  }

  const hasPm = subIndices.some((s) => {
    const p = s.pollutant.toLowerCase();
    return p.includes('pm2') || p.includes('pm10');
  });

  if (subIndices.length < 3 || !hasPm) {
    // Insufficient pollutants for an official CPCB AQI determination
    return {
      aqi: 0,
      category: 'insufficient-data',
      dominantPollutant: 'none',
      subIndices,
      status: 'insufficient_data',
      reason: `CPCB criteria requires at least 3 pollutants including PM2.5 or PM10. Received ${subIndices.length} valid pollutants.`,
      methodology: 'Central Pollution Control Board (CPCB) NAQI Technical Standard 2014',
    };
  }

  // Maximum sub-index determines AQI and dominant pollutant with deterministic tie-breaking
  let maxSub = -1;
  for (const s of subIndices) {
    if (s.subIndex > maxSub) {
      maxSub = s.subIndex;
    }
  }

  // Deterministic tie-breaking: iterate through CPCB_TIE_BREAK_ORDER
  let dominant = '';
  for (const key of CPCB_TIE_BREAK_ORDER) {
    const match = subIndices.find((s) => {
      const norm = s.pollutant.toLowerCase().replace(/[\.\s_-]/g, '');
      return norm === key && s.subIndex === maxSub;
    });
    if (match) {
      dominant = match.pollutant;
      break;
    }
  }

  if (!dominant && subIndices.length > 0) {
    dominant = subIndices[0].pollutant;
  }

  return {
    aqi: maxSub,
    category: getCategoryFromSubIndex(maxSub),
    dominantPollutant: dominant,
    subIndices,
    status: 'valid',
    methodology: 'Central Pollution Control Board (CPCB) NAQI Technical Standard 2014',
  };
}
