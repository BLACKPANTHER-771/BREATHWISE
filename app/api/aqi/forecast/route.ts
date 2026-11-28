import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/client';
import { getActiveForecastsByStation } from '@/lib/air-providers/forecast/service';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const stationId = searchParams.get('stationId') || 'ito-cpcb';

    const supabase = createClient();
    let rows: any[] = [];
    try {
      rows = await getActiveForecastsByStation(supabase, stationId);
    } catch {
      // Graceful fallback if database connection or table is unavailable
      rows = [];
    }

    if (!rows || rows.length === 0) {
      return NextResponse.json(
        {
          status: 'no_forecast',
          stationId,
          forecasts: [],
          message: `No active forecast cycle is currently published for station '${stationId}'.`,
          disclaimer: 'Model-derived forecast indicator. Not official regulatory CPCB monitoring AQI.',
        },
        {
          headers: {
            'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
          },
        }
      );
    }

    const cycleAnchorAt = rows[0]?.cycle_anchor_at;
    const modelRunAt = rows[0]?.model_run_at;
    const ageHours = cycleAnchorAt
      ? (Date.now() - new Date(cycleAnchorAt).getTime()) / (1000 * 3600)
      : 999;
    const isStale = ageHours > 24;

    return NextResponse.json(
      {
        status: isStale ? 'stale' : 'active',
        stationId,
        cycleAnchorAt,
        modelRunAt,
        isStale,
        ageHours: Math.round(ageHours * 10) / 10,
        forecastCount: rows.length,
        disclaimer: 'BreatheWise CPCB Equivalent Forecast. Derived from atmospheric transport models (ECMWF-IFS-CAMS). Not official regulatory CPCB monitoring AQI.',
        forecasts: rows,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=300',
        },
      }
    );
  } catch (err: any) {
    return NextResponse.json(
      {
        error: 'Failed to retrieve active forecast cycle.',
        details: err?.message || String(err),
      },
      { status: 500 }
    );
  }
}
