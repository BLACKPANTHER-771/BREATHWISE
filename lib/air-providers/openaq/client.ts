/**
 * OpenAQ API v3 Client & Provider Module
 *
 * Implements server-side data fetching for:
 * - Station discovery (bbox & coordinates)
 * - Location details & sensor registries
 * - Latest measurements with UTC & Asia/Kolkata timestamps
 * - Historical aggregations (daily & hourly)
 *
 * Security: Uses OPENAQ_API_KEY from environment. Never exposes key to browser.
 */

export interface OpenAQLocation {
  id: number;
  name: string;
  locality: string | null;
  timezone: string;
  country: { id: number; code: string; name: string };
  owner: { id: number; name: string };
  provider: { id: number; name: string };
  isMonitor: boolean;
  coordinates: { latitude: number; longitude: number };
  datetimeFirst: { utc: string; local: string } | null;
  datetimeLast: { utc: string; local: string } | null;
  sensors: Array<{
    id: number;
    name: string;
    parameter: {
      id: number;
      name: string;
      units: string;
      displayName: string | null;
    };
  }>;
}

export interface OpenAQLatestMeasurement {
  sensorsId: number;
  value: number;
  datetime: { utc: string; local: string };
  parameter?: {
    id: number;
    name: string;
    units: string;
    displayName: string | null;
  };
}

import { sharedOpenAQRateLimiter, OpenAQRateLimiter } from './rate-limiter';

export interface OpenAQSensorMeasurement {
  value: number;
  period: {
    label: string;
    interval: string;
    datetimeFrom: { utc: string; local: string };
    datetimeTo: { utc: string; local: string };
  };
  parameter: {
    id: number;
    name: string;
    units: string;
  };
}

export interface OpenAQLocationQueryParams {
  bbox?: string;
  countries_id?: number;
  iso?: string;
  city?: string;
  page?: number;
  limit?: number;
}

export interface OpenAQPaginatedResponse<T> {
  meta?: {
    name?: string;
    website?: string;
    page: number;
    limit: number;
    found: number | string;
  };
  results: T[];
}

export class OpenAQRateLimitError extends Error {
  constructor(message = 'OpenAQ API rate limit exceeded (60 req/min). Please try again shortly.') {
    super(message);
    this.name = 'OpenAQRateLimitError';
  }
}

export class OpenAQProvider {
  private baseUrl = 'https://api.openaq.org/v3';
  private apiKey: string;
  private rateLimiter: OpenAQRateLimiter;

  constructor(apiKey?: string, rateLimiter?: OpenAQRateLimiter) {
    this.apiKey = apiKey || process.env.OPENAQ_API_KEY || '';
    this.rateLimiter = rateLimiter || sharedOpenAQRateLimiter;
  }

  private async fetch<T>(path: string): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Accept': 'application/json',
    };

    if (this.apiKey) {
      headers['X-API-Key'] = this.apiKey;
    }

    try {
      const { data } = await this.rateLimiter.execute<T>(() =>
        fetch(url, {
          headers,
          next: { revalidate: 300 }, // Cache 5 min in Next.js
        })
      );
      return data;
    } catch (err: any) {
      if (err.message?.includes('HTTP 429') || err.message?.includes('rate limit')) {
        throw new OpenAQRateLimitError(err.message);
      }
      throw err;
    }
  }

  /**
   * Generic discovery method supporting bounding boxes, countries, cities, and pagination
   */
  async getLocations(params: OpenAQLocationQueryParams = {}): Promise<OpenAQPaginatedResponse<OpenAQLocation>> {
    const query = new URLSearchParams();

    if (params.bbox) query.set('bbox', params.bbox);
    if (params.countries_id) query.set('countries_id', String(params.countries_id));
    if (params.iso) query.set('iso', params.iso);
    if (params.city) query.set('city', params.city);
    query.set('page', String(params.page || 1));
    query.set('limit', String(Math.min(params.limit || 100, 100)));

    const endpoint = `/locations?${query.toString()}`;
    const data = await this.fetch<OpenAQPaginatedResponse<OpenAQLocation>>(endpoint);
    return {
      meta: data.meta,
      results: data.results || [],
    };
  }

  /**
   * Discovers locations in Delhi NCR region using bounding box:
   * minX, minY, maxX, maxY (76.8, 28.3, 77.5, 28.9)
   */
  async getDelhiNCRLocations(limit = 100): Promise<OpenAQLocation[]> {
    const data = await this.getLocations({
      bbox: '76.8,28.3,77.5,28.9',
      limit,
    });
    return data.results;
  }

  /**
   * Discovers nationwide locations across India (Country ID: 9)
   */
  async getIndiaLocations(params: { page?: number; limit?: number; city?: string } = {}): Promise<OpenAQPaginatedResponse<OpenAQLocation>> {
    return this.getLocations({
      countries_id: 9,
      page: params.page || 1,
      limit: params.limit || 100,
      city: params.city,
    });
  }

  /**
   * Global station discovery with pagination
   */
  async getGlobalLocations(params: { page?: number; limit?: number } = {}): Promise<OpenAQPaginatedResponse<OpenAQLocation>> {
    return this.getLocations({
      page: params.page || 1,
      limit: params.limit || 100,
    });
  }

  /**
   * Retrieves single location details by ID
   */
  async getLocationById(id: number): Promise<OpenAQLocation | null> {
    const data = await this.fetch<{ results: OpenAQLocation[] }>(`/locations/${id}`);
    return data.results?.[0] || null;
  }

  /**
   * Retrieves latest measurements for a specific location
   */
  async getLatestMeasurements(locationId: number): Promise<OpenAQLatestMeasurement[]> {
    const data = await this.fetch<{ results: OpenAQLatestMeasurement[] }>(
      `/locations/${locationId}/latest`
    );
    return data.results || [];
  }

  /**
   * Retrieves daily aggregated measurements for a sensor
   */
  async getSensorDailyAggregates(
    sensorId: number,
    limit = 30,
    dateFrom?: string,
    dateTo?: string
  ): Promise<OpenAQSensorMeasurement[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    const data = await this.fetch<{ results: OpenAQSensorMeasurement[] }>(
      `/sensors/${sensorId}/days?${params.toString()}`
    );
    return data.results || [];
  }

  /**
   * Retrieves hourly aggregated measurements for a sensor
   */
  async getSensorHourlyAggregates(
    sensorId: number,
    limit = 24,
    datetimeFrom?: string,
    datetimeTo?: string
  ): Promise<OpenAQSensorMeasurement[]> {
    const params = new URLSearchParams({ limit: String(limit) });
    if (datetimeFrom) params.set('datetime_from', datetimeFrom);
    if (datetimeTo) params.set('datetime_to', datetimeTo);
    const data = await this.fetch<{ results: OpenAQSensorMeasurement[] }>(
      `/sensors/${sensorId}/hours?${params.toString()}`
    );
    return data.results || [];
  }
}
