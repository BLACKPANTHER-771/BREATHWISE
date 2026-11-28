import { NextResponse } from 'next/server';
import { AirIngestionService } from '@/lib/air-providers/ingestion-service';

export const dynamic = 'force-dynamic';

/**
 * Background Air Quality Ingestion Route
 * 
 * Invoked periodically (e.g. hourly) by Cloudflare Cron Triggers or administrative webhook.
 * - Authenticated via Authorization: Bearer <CRON_SECRET> header.
 * - Discovers active stations and ingests deduplicated observations into Supabase.
 * - Enforces rate limiting and concurrency locking to prevent overlapping executions.
 */
export async function POST(request: Request) {
  try {
    const cronSecret = process.env.CRON_SECRET;
    const authHeader = request.headers.get('authorization');
    const isProduction = process.env.NODE_ENV === 'production';

    // 1. Fail securely if secret is unconfigured in production
    if (isProduction && (!cronSecret || cronSecret.length < 16)) {
      return NextResponse.json(
        { error: 'CRON_SECRET is not configured on the production server. Ingestion endpoint is locked.' },
        { status: 503 }
      );
    }

    // 2. Strict bearer authorization check
    if (cronSecret && cronSecret.length >= 16) {
      if (!authHeader || authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json(
          { error: 'Unauthorized. Invalid or missing Bearer token.' },
          { status: 401 }
        );
      }
    } else if (isProduction) {
      return NextResponse.json(
        { error: 'Unauthorized. Authentication required.' },
        { status: 401 }
      );
    }

    const { searchParams } = new URL(request.url);
    const batchSize = Math.min(parseInt(searchParams.get('batchSize') || '15', 10), 30);
    const countryId = searchParams.get('countryId') ? parseInt(searchParams.get('countryId')!, 10) : undefined;
    const bbox = searchParams.get('bbox') || undefined;

    const ingestion = new AirIngestionService();
    const summary = await ingestion.syncStationsAndObservations({
      batchSize,
      countryId,
      bbox,
      delayBetweenReqMs: 1200, // Conservative >= 1,000ms spacing to strictly enforce <= 50 req/min
    });

    // 3. Accurate reporting: partial failures cannot be reported as full success
    const isFullSuccess = summary.errors.length === 0 && summary.stationsUpserted > 0;
    const isPartialSuccess = summary.errors.length > 0 && summary.stationsUpserted > 0;
    const status = isFullSuccess ? 'completed' : isPartialSuccess ? 'partial_failure' : 'failed';
    const httpStatus = isFullSuccess ? 200 : isPartialSuccess ? 207 : 500;

    return NextResponse.json(
      {
        success: isFullSuccess,
        status,
        hasErrors: summary.errors.length > 0,
        timestamp: new Date().toISOString(),
        summary,
      },
      { status: httpStatus }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        success: false,
        status: 'error',
        error: 'Failed to execute air quality synchronization.',
        details: err?.message || String(err),
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  // Allow GET with same handler for simple cron ping providers
  return POST(request);
}
