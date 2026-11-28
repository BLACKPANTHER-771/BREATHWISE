import { NextResponse } from 'next/server';
import { AirQualityService } from '@/lib/air-providers/service';
import { OpenAQRateLimitError } from '@/lib/air-providers/openaq/client';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const locationIdParam = searchParams.get('stationId') || '235'; // Anand Vihar default
    const locationId = parseInt(locationIdParam, 10) || 235;

    const service = new AirQualityService();
    const observation = await service.getLiveStationAirQuality(locationId);

    return NextResponse.json(observation, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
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
        error: 'Failed to retrieve live air quality observations.',
        details: err?.message || String(err),
      },
      { status: 502 }
    );
  }
}
