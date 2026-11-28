import { NextResponse } from 'next/server';
import { AirQualityService } from '@/lib/air-providers/service';
import { OpenAQRateLimitError } from '@/lib/air-providers/openaq/client';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const locationIdParam = searchParams.get('stationId') || '235';
    const locationId = parseInt(locationIdParam, 10) || 235;
    const range = (searchParams.get('range') || '14d') as '24h' | '7d' | '14d';
    const pollutant = searchParams.get('pollutant') || 'pm25';

    const validRanges = ['24h', '7d', '14d'] as const;
    const selectedRange = validRanges.includes(range) ? range : '14d';

    const service = new AirQualityService();
    const trendResult = await service.getStationHistoricalTrend(locationId, selectedRange, pollutant);

    return NextResponse.json(trendResult, {
      headers: {
        'Cache-Control': 'public, s-maxage=900, stale-while-revalidate=300',
      },
    });
  } catch (err: any) {
    if (err instanceof OpenAQRateLimitError) {
      return NextResponse.json(
        { error: 'OpenAQ API rate limit reached. Please try again shortly.', details: err.message },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }
    return NextResponse.json(
      {
        error: 'Failed to retrieve historical AQI trend.',
        details: err?.message || String(err),
      },
      { status: 502 }
    );
  }
}
