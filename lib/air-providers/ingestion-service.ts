import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AirQualityService, NormalizedStation } from './service';

export interface IngestionSummary {
  stationsProcessed: number;
  stationsUpserted: number;
  stationsSkipped: number;
  observationsIngested: number;
  observationsSkippedStale: number;
  observationsSkippedIncomplete: number;
  errors: string[];
  durationMs: number;
}

export interface IngestionOptions {
  batchSize?: number; // max stations to process in one sync run (default 15)
  delayBetweenReqMs?: number; // minimum ms delay between station syncs (default 1200ms for <= 50 req/min)
  countryId?: number; // default 9 (India)
  bbox?: string; // e.g. Delhi NCR '76.8,28.3,77.5,28.9'
  city?: string;
}

/**
 * Process-Local Concurrency Mutex
 * 
 * NOTE ON DISTRIBUTED CONCURRENCY (Cloudflare Workers Architecture):
 * In a serverless/edge runtime, this in-memory flag protects strictly within
 * the local Worker isolate/V8 heap. If Cloudflare receives simultaneous external
 * triggers routed to different worker isolates, an in-memory boolean alone does not
 * synchronize across independent isolates.
 * 
 * CLOUDFLARE CRON ARCHITECTURE MITIGATION:
 * 1. Cloudflare Scheduled Cron Triggers dispatch a single event to a single worker instance
 *    per scheduled interval (e.g. hourly '0 * * * *'), preventing multi-instance concurrency.
 * 2. Ingestion endpoint is strictly protected by CRON_SECRET, preventing unauthorized public pings.
 * 3. Idempotent Supabase upserts (`onConflict: 'id'` and `onConflict: 'station_id,observed_at'`)
 *    guarantee that even under hypothetical concurrent execution, database state is never corrupted.
 */
let isSyncing = false;

export class AirIngestionService {
  private service: AirQualityService;
  private supabase: SupabaseClient | null = null;

  constructor(supabaseClient?: SupabaseClient) {
    this.service = new AirQualityService();

    if (supabaseClient) {
      this.supabase = supabaseClient;
    } else {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const secretKey = process.env.SUPABASE_SECRET_KEY;
      if (url && secretKey && secretKey.length > 20 && !secretKey.includes('placeholder')) {
        this.supabase = createClient(url, secretKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
      }
    }
  }

  /**
   * Safe delay helper enforcing conservative rate limit spacing (>= 1,000ms)
   */
  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Syncs active monitoring stations and their deduplicated current observations
   * into hosted Supabase database tables `stations` and `aqi_observations`.
   */
  async syncStationsAndObservations(options: IngestionOptions = {}): Promise<IngestionSummary> {
    const startTime = Date.now();
    const summary: IngestionSummary = {
      stationsProcessed: 0,
      stationsUpserted: 0,
      stationsSkipped: 0,
      observationsIngested: 0,
      observationsSkippedStale: 0,
      observationsSkippedIncomplete: 0,
      errors: [],
      durationMs: 0,
    };

    if (isSyncing) {
      summary.errors.push('Isolate-local synchronization already in progress. Skipping overlapping run.');
      summary.durationMs = Date.now() - startTime;
      return summary;
    }

    isSyncing = true;

    try {
      if (!this.supabase) {
        summary.errors.push('Supabase privileged service client is unconfigured. Running in dry-run mode.');
      }

      const limit = Math.min(options.batchSize || 15, 50);
      // Enforce at least 1,200ms spacing (capping at 50 req/min under the 60 req/min limit)
      const delayMs = Math.max(options.delayBetweenReqMs || 1200, 1000);

      // 1. Discover stations (Delhi NCR default, or custom bbox / country)
      const discovery = await this.service.getStations({
        bbox: options.bbox || '76.8,28.3,77.5,28.9', // Delhi NCR default
        countryId: options.countryId,
        city: options.city,
        limit,
      });

      const candidateStations = discovery.stations;

      for (const station of candidateStations) {
        summary.stationsProcessed++;

        // 2. Upsert Station record into public.stations
        if (this.supabase) {
          try {
            const { error: stationErr } = await this.supabase
              .from('stations')
              .upsert(
                {
                  id: station.id,
                  name: station.name,
                  city: station.city || 'Delhi NCR',
                  provider: station.provider || 'OpenAQ v3',
                  latitude: station.coordinates.latitude,
                  longitude: station.coordinates.longitude,
                  is_active: station.isActive,
                  last_reported_at: station.lastReportedUtc,
                },
                { onConflict: 'id' }
              );

            if (stationErr) {
              summary.errors.push(`Station upsert error (${station.id}): ${stationErr.message}`);
            } else {
              summary.stationsUpserted++;
            }
          } catch (e: any) {
            summary.errors.push(`Station write exception (${station.id}): ${e.message}`);
          }
        } else {
          summary.stationsUpserted++;
        }

        // Throttle to respect OpenAQ rate limit
        await this.delay(delayMs);

        // 3. For active stations, fetch deduplicated live observations
        if (station.isActive && station.openAqId) {
          try {
            const observation = await this.service.getLiveStationAirQuality(station.openAqId);

            if (observation.dataLabel !== 'observed') {
              summary.observationsSkippedStale++;
              continue;
            }

            // Verify minimum CPCB completeness (valid status)
            if (observation.cpcbAqi.status !== 'valid') {
              summary.observationsSkippedIncomplete++;
              continue;
            }

            // Extract criteria pollutants
            const findVal = (param: string) => {
              const p = observation.pollutants.find((item) => item.name.toUpperCase() === param);
              return p ? p.value : null;
            };

            const obsPayload = {
              station_id: station.id,
              aqi: observation.cpcbAqi.aqi,
              aqi_category: observation.cpcbAqi.category,
              pm25: findVal('PM25'),
              pm10: findVal('PM10'),
              no2: findVal('NO2'),
              o3: findVal('O3'),
              co: findVal('CO'),
              so2: findVal('SO2'),
              observed_at: observation.observedAtUtc,
              source_attribution: observation.sourceAttribution,
            };

            if (this.supabase) {
              const { error: obsErr } = await this.supabase
                .from('aqi_observations')
                .upsert(obsPayload, { onConflict: 'station_id,observed_at' });

              if (obsErr) {
                summary.errors.push(`Observation upsert error (${station.id}): ${obsErr.message}`);
              } else {
                summary.observationsIngested++;
              }
            } else {
              summary.observationsIngested++;
            }
          } catch (obsErr: any) {
            summary.errors.push(`Observation fetch failed for ${station.id}: ${obsErr.message}`);
          }
        } else {
          summary.observationsSkippedStale++;
        }
      }
    } catch (globalErr: any) {
      summary.errors.push(`Ingestion pipeline fatal error: ${globalErr.message}`);
    } finally {
      isSyncing = false;
      summary.durationMs = Date.now() - startTime;
    }

    return summary;
  }
}
