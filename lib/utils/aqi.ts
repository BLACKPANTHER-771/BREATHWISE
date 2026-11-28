import type { AqiCategory, AqiCategoryInfo } from '@/lib/types';

/**
 * Derives the CPCB AQI category from numeric AQI and optional explicit category metadata.
 * 
 * Safety Rules (Phase 7C.4):
 * 1. If explicitCategory is 'insufficient-data', returns 'insufficient-data' regardless of numeric value.
 * 2. If aqi is null, undefined, or NaN, returns 'insufficient-data'.
 * 3. Sentinel numeric 0 with missing/insufficient data returns 'insufficient-data'.
 * 4. Genuine valid AQI 0 (pristine air quality where completeness is satisfied) returns 'good'
 *    when explicitCategory is 'good' or validated.
 */
export function getAqiCategory(
  aqi: number | null | undefined,
  explicitCategory?: AqiCategory | string | null
): AqiCategory {
  if (
    explicitCategory === 'insufficient-data' ||
    explicitCategory === 'insufficient_data' ||
    explicitCategory === 'insufficient'
  ) {
    return 'insufficient-data';
  }

  if (aqi === null || aqi === undefined || !Number.isFinite(aqi) || aqi < 0) {
    return 'insufficient-data';
  }

  // Sentinel 0 check: if aqi is 0 and explicitCategory is NOT 'good', treat as insufficient data
  if (aqi === 0) {
    if (explicitCategory === 'good') {
      return 'good';
    }
    return 'insufficient-data';
  }

  if (aqi > 0 && aqi <= 50) return 'good';
  if (aqi <= 100) return 'satisfactory';
  if (aqi <= 200) return 'moderate';
  if (aqi <= 300) return 'poor';
  if (aqi <= 400) return 'very-poor';
  return 'severe';
}

export const AQI_INFO: Record<AqiCategory, AqiCategoryInfo> = {
  good: {
    label: 'Good',
    hex: '#10B981',
    bg: 'rgba(16,185,129,0.12)',
    border: 'rgba(16,185,129,0.3)',
  },
  satisfactory: {
    label: 'Satisfactory',
    hex: '#84CC16',
    bg: 'rgba(132,204,22,0.12)',
    border: 'rgba(132,204,22,0.3)',
  },
  moderate: {
    label: 'Moderate',
    hex: '#F59E0B',
    bg: 'rgba(245,158,11,0.12)',
    border: 'rgba(245,158,11,0.3)',
  },
  poor: {
    label: 'Poor',
    hex: '#F97316',
    bg: 'rgba(249,115,22,0.12)',
    border: 'rgba(249,115,22,0.3)',
  },
  'very-poor': {
    label: 'Very Poor',
    hex: '#EF4444',
    bg: 'rgba(239,68,68,0.12)',
    border: 'rgba(239,68,68,0.3)',
  },
  severe: {
    label: 'Severe',
    hex: '#991B1B',
    bg: 'rgba(153,27,27,0.15)',
    border: 'rgba(153,27,27,0.4)',
  },
  'insufficient-data': {
    label: 'Insufficient Data',
    hex: '#64748B', // Neutral slate gray
    bg: 'rgba(100,116,139,0.12)',
    border: 'rgba(100,116,139,0.3)',
  },
};

export function getAqiInfo(
  aqi: number | null | undefined,
  explicitCategory?: AqiCategory | string | null
): AqiCategoryInfo & { category: AqiCategory } {
  const category = getAqiCategory(aqi, explicitCategory);
  return { ...AQI_INFO[category], category };
}

export function getAqiHealthAdvice(category: AqiCategory): string {
  const advice: Record<AqiCategory, string> = {
    good: 'Air quality is satisfactory. Enjoy outdoor activities.',
    satisfactory: 'Acceptable air quality. Unusually sensitive people should limit prolonged exertion.',
    moderate: 'Moderate pollution. Sensitive groups should reduce prolonged outdoor exertion.',
    poor: 'Unhealthy for sensitive groups. Everyone should limit prolonged outdoor exertion.',
    'very-poor': 'Health alert. Everyone should avoid prolonged outdoor exertion. Use masks.',
    severe: 'Hazardous. Health emergency. Stay indoors. Use high-quality air purifiers.',
    'insufficient-data':
      'Air quality data is currently insufficient for official health indexing. Exercise standard precautions until verified data resumes.',
  };
  return advice[category] ?? advice['insufficient-data'];
}

/**
 * Formats numeric AQI for user display, returning '—' when data is insufficient.
 */
export function formatAqiDisplay(
  aqi: number | null | undefined,
  category?: AqiCategory | string | null
): string {
  if (
    category === 'insufficient-data' ||
    category === 'insufficient_data' ||
    category === 'insufficient' ||
    aqi === null ||
    aqi === undefined ||
    !Number.isFinite(aqi) ||
    (aqi === 0 && category !== 'good')
  ) {
    return '—';
  }
  return Math.round(aqi).toString();
}
