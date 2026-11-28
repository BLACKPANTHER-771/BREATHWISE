/**
 * Photon Geocoding Service (Komoot / OpenStreetMap)
 * Free, lightweight, open-source geocoding service.
 */

export interface GeocodingResult {
  id: string;
  name: string;
  city?: string;
  state?: string;
  country?: string;
  coordinates: [number, number]; // [longitude, latitude]
  label: string;
}

interface PhotonFeature {
  type: string;
  geometry: {
    type: string;
    coordinates: [number, number]; // [lng, lat]
  };
  properties: {
    osm_id?: number;
    name?: string;
    city?: string;
    state?: string;
    country?: string;
    district?: string;
    street?: string;
    housenumber?: string;
    postcode?: string;
  };
}

interface PhotonResponse {
  type: string;
  features: PhotonFeature[];
}

/**
 * Searches locations using Photon's public geocoding API.
 * Query string is sanitized and URI encoded.
 */
export async function searchPhotonLocations(
  query: string,
  limit = 5
): Promise<GeocodingResult[]> {
  const trimmed = query.trim();
  if (!trimmed || trimmed.length < 2) {
    return [];
  }

  try {
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(trimmed)}&limit=${limit}`;
    const res = await fetch(url, {
      headers: {
        Accept: 'application/json',
      },
    });

    if (!res.ok) {
      console.warn(`Photon geocoding failed with status ${res.status}`);
      return [];
    }

    const data: PhotonResponse = await res.json();
    if (!data || !Array.isArray(data.features)) {
      return [];
    }

    return parsePhotonFeatures(data.features);
  } catch (error) {
    console.warn('Photon geocoding network error:', error);
    return [];
  }
}

/**
 * Parses raw Photon GeoJSON features into clean GeocodingResult items.
 */
export function parsePhotonFeatures(features: PhotonFeature[]): GeocodingResult[] {
  const results: GeocodingResult[] = [];

  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    if (
      !f.geometry ||
      f.geometry.type !== 'Point' ||
      !Array.isArray(f.geometry.coordinates) ||
      f.geometry.coordinates.length < 2
    ) {
      continue;
    }

    const [lng, lat] = f.geometry.coordinates;
    if (typeof lng !== 'number' || typeof lat !== 'number' || isNaN(lng) || isNaN(lat)) {
      continue;
    }

    const props = f.properties || {};
    const name = props.name || props.city || props.district || 'Location';
    const city = props.city || props.district;
    const state = props.state;
    const country = props.country;

    // Build human-friendly label avoiding duplicates
    const parts: string[] = [name];
    if (city && city !== name) parts.push(city);
    if (state && state !== city && state !== name) parts.push(state);
    if (country) parts.push(country);

    const label = parts.join(', ');
    const id = props.osm_id ? `osm-${props.osm_id}` : `geo-${i}-${lng.toFixed(4)}-${lat.toFixed(4)}`;

    results.push({
      id,
      name,
      city,
      state,
      country,
      coordinates: [lng, lat],
      label,
    });
  }

  return results;
}
