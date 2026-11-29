/**
 * BreatheWise Phase 6D - Station Filter Engine & Types
 * 
 * Provides filter logic across Pollutants, CPCB AQI Categories,
 * Freshness states, and Monitoring Providers with zero synthetic data.
 */

import { StationData } from '@/components/map/station-panel';

export interface StationFilters {
  region: string;    // 'all-ncr' | 'new-delhi' | 'faridabad' | 'ghaziabad' | 'noida' | 'gurugram' | 'greater-noida'
  pollutant: string; // 'all' | 'pm25' | 'pm10' | 'no2' | 'so2' | 'co' | 'o3'
  category: string;  // 'all' | 'good' | 'satisfactory' | 'moderate' | 'poor' | 'very_poor' | 'severe' | 'insufficient'
  freshness: string; // 'all' | 'active' | 'stale' | 'unavailable'
  provider: string;  // 'all' | 'dpcc' | 'cpcb' | 'imd' | 'other'
}

export const DEFAULT_STATION_FILTERS: StationFilters = {
  region: 'all-ncr',
  pollutant: 'all',
  category: 'all',
  freshness: 'all',
  provider: 'all',
};

/**
 * Checks whether a station belongs to a designated NCR region.
 */
export function isStationInRegion(station: StationData, regionId: string): boolean {
  if (!regionId || regionId === 'all-ncr') return true;
  const name = (station.name || '').toLowerCase();
  const city = (station.city || '').toLowerCase();
  const lat = station.coordinates?.latitude;
  const lng = station.coordinates?.longitude;

  switch (regionId) {
    case 'greater-noida':
      if (city.includes('greater noida') || name.includes('greater noida') || name.includes('knowledge park')) return true;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return lng >= 77.40 && lng <= 77.62 && lat >= 28.38 && lat <= 28.62;
      }
      return false;
    case 'noida':
      if ((city.includes('noida') || name.includes('noida')) && !city.includes('greater noida') && !name.includes('greater noida') && !name.includes('knowledge park')) return true;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return lng >= 77.28 && lng <= 77.42 && lat >= 28.48 && lat <= 28.65;
      }
      return false;
    case 'faridabad':
      if (city.includes('faridabad') || name.includes('faridabad') || name.includes('hspcb')) return true;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return lng >= 77.20 && lng <= 77.42 && lat >= 28.28 && lat <= 28.48;
      }
      return false;
    case 'ghaziabad':
      if (city.includes('ghaziabad') || name.includes('ghaziabad') || name.includes('vasundhara') || name.includes('sanjay nagar') || name.includes('loni') || name.includes('indirapuram')) return true;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return lng >= 77.25 && lng <= 77.52 && lat >= 28.58 && lat <= 28.78;
      }
      return false;
    case 'gurugram':
      if (city.includes('gurugram') || city.includes('gurgaon') || name.includes('gurugram') || name.includes('gurgaon') || name.includes('gwal pahari') || name.includes('vikas sadan')) return true;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return lng >= 76.88 && lng <= 77.16 && lat >= 28.32 && lat <= 28.56;
      }
      return false;
    case 'new-delhi':
      if (
        (city.includes('delhi') || name.includes('delhi') || name.includes('dpcc') || name.includes('cpcb') || name.includes('imd')) &&
        !city.includes('noida') && !name.includes('noida') &&
        !city.includes('faridabad') && !name.includes('faridabad') &&
        !city.includes('ghaziabad') && !name.includes('ghaziabad') &&
        !city.includes('gurugram') && !city.includes('gurgaon') && !name.includes('gurugram') && !name.includes('gurgaon')
      ) return true;
      if (typeof lat === 'number' && typeof lng === 'number') {
        return lng >= 76.98 && lng <= 77.36 && lat >= 28.44 && lat <= 28.88;
      }
      return false;
    default:
      return true;
  }
}

export const POLLUTANT_FILTER_OPTIONS = [
  { id: 'all', label: 'All Pollutants' },
  { id: 'pm25', label: 'PM2.5' },
  { id: 'pm10', label: 'PM10' },
  { id: 'no2', label: 'NO2' },
  { id: 'so2', label: 'SO2' },
  { id: 'co', label: 'CO' },
  { id: 'o3', label: 'O3' },
];

export const CATEGORY_FILTER_OPTIONS = [
  { id: 'all', label: 'All Categories' },
  { id: 'good', label: 'Good (0–50)', hex: '#10B981' },
  { id: 'satisfactory', label: 'Satisfactory (51–100)', hex: '#84CC16' },
  { id: 'moderate', label: 'Moderate (101–200)', hex: '#EAB308' },
  { id: 'poor', label: 'Poor (201–300)', hex: '#F97316' },
  { id: 'very_poor', label: 'Very Poor (301–400)', hex: '#EF4444' },
  { id: 'severe', label: 'Severe (401+)', hex: '#7F1D1D' },
  { id: 'insufficient', label: 'Insufficient Data', hex: '#64748B' },
];

export const FRESHNESS_FILTER_OPTIONS = [
  { id: 'all', label: 'All Freshness' },
  { id: 'active', label: 'Active (< 24h)' },
  { id: 'stale', label: 'Stale (≥ 24h)' },
  { id: 'unavailable', label: 'Unavailable' },
];

export const PROVIDER_FILTER_OPTIONS = [
  { id: 'all', label: 'All Providers' },
  { id: 'dpcc', label: 'DPCC (Delhi)' },
  { id: 'cpcb', label: 'CPCB' },
  { id: 'imd', label: 'IMD' },
  { id: 'other', label: 'Other' },
];

/**
 * Checks whether a station satisfies the active filter settings.
 */
export function matchesStationFilters(
  station: StationData,
  filters: StationFilters,
  liveAqi?: number | null
): boolean {
  if (!station) return false;

  // 0. Region filter
  if (filters.region && filters.region !== 'all-ncr') {
    if (!isStationInRegion(station, filters.region)) {
      return false;
    }
  }

  // 1. Pollutant filter
  if (filters.pollutant && filters.pollutant !== 'all') {
    const sensors = (station.availableSensors || []).map((s) => s.toLowerCase());
    if (!sensors.includes(filters.pollutant.toLowerCase())) {
      return false;
    }
  }

  // 2. Freshness filter
  const isStale =
    station.freshness === 'stale' ||
    (!station.isActive && Boolean(station.lastReportedUtc));
  const isUnavailable =
    station.freshness === 'never_reported' ||
    station.freshness === 'unavailable' ||
    (!station.lastReportedUtc && !station.isActive);
  const isActive = station.isActive && !isStale && !isUnavailable;

  if (filters.freshness === 'active' && !isActive) return false;
  if (filters.freshness === 'stale' && !isStale) return false;
  if (filters.freshness === 'unavailable' && !isUnavailable) return false;

  // 3. Provider filter
  if (filters.provider && filters.provider !== 'all') {
    const prov = (station.provider || '').toLowerCase();
    if (filters.provider === 'dpcc' && !prov.includes('dpcc')) return false;
    if (filters.provider === 'cpcb' && !prov.includes('cpcb')) return false;
    if (filters.provider === 'imd' && !prov.includes('imd')) return false;
    if (
      filters.provider === 'other' &&
      (prov.includes('dpcc') || prov.includes('cpcb') || prov.includes('imd'))
    ) {
      return false;
    }
  }

  // 4. AQI Category filter
  if (filters.category && filters.category !== 'all') {
    const hasAqi = typeof liveAqi === 'number' && !isNaN(liveAqi) && liveAqi > 0;

    if (!hasAqi) {
      return filters.category === 'insufficient';
    }

    if (filters.category === 'insufficient') return false;
    if (filters.category === 'good' && !(liveAqi >= 0 && liveAqi <= 50)) return false;
    if (filters.category === 'satisfactory' && !(liveAqi >= 51 && liveAqi <= 100)) return false;
    if (filters.category === 'moderate' && !(liveAqi >= 101 && liveAqi <= 200)) return false;
    if (filters.category === 'poor' && !(liveAqi >= 201 && liveAqi <= 300)) return false;
    if (filters.category === 'very_poor' && !(liveAqi >= 301 && liveAqi <= 400)) return false;
    if (filters.category === 'severe' && !(liveAqi >= 401)) return false;
  }

  return true;
}

/**
 * Filters a list of stations using search query and filter criteria.
 */
export function filterStations(
  stations: StationData[],
  filters: StationFilters,
  searchQuery: string = '',
  liveAqiMap: Record<number, number> = {}
): StationData[] {
  const query = searchQuery.trim().toLowerCase();

  return stations.filter((station) => {
    // Search text match
    if (query) {
      const matchName = station.name?.toLowerCase().includes(query);
      const matchCity = station.city?.toLowerCase().includes(query);
      const matchProv = station.provider?.toLowerCase().includes(query);
      if (!matchName && !matchCity && !matchProv) {
        return false;
      }
    }

    // Filter match
    const liveAqi = liveAqiMap[station.openAqId];
    return matchesStationFilters(station, filters, liveAqi);
  });
}
