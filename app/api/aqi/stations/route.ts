import { NextResponse } from 'next/server';
import { AirQualityService } from '@/lib/air-providers/service';
import { OpenAQRateLimitError } from '@/lib/air-providers/openaq/client';
import { filterVerifiedStations } from '@/lib/air-providers/india-stations';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const scope = searchParams.get('scope') || 'delhi-ncr'; // Scoped to Delhi NCR (6 regions)
    const countryIdParam = searchParams.get('countryId');
    const city = searchParams.get('city') || undefined;
    const state = searchParams.get('state') || undefined;
    const bboxParam = searchParams.get('bbox') || undefined;
    const page = parseInt(searchParams.get('page') || '1', 10);
    const limit = Math.min(parseInt(searchParams.get('limit') || '200', 10), 200);

    // Default to Delhi NCR bounding box (covers New Delhi, Faridabad, Ghaziabad, Noida, Gurugram, Greater Noida)
    const bbox = bboxParam || (!city ? '76.8,28.2,77.6,28.95' : undefined);
    const countryId = countryIdParam ? parseInt(countryIdParam, 10) : undefined;

    const service = new AirQualityService();
    let result = await service.getStations({
      bbox,
      countryId,
      city,
      page,
      limit,
    });

    // Fallback to verified statutory CAAQMS registry if live provider returns 0 stations (offline / sandbox / rate-limit)
    if (!result || !result.stations || result.stations.length === 0) {
      const fallbackList = filterVerifiedStations({
        city,
        state,
        bbox: bbox || bboxParam,
        limit,
      });

      if (fallbackList.length > 0) {
        const activeList = fallbackList.filter((s) => s.isActive);
        const staleList = fallbackList.filter((s) => s.freshness === 'stale');
        result = {
          total: fallbackList.length,
          activeCount: activeList.length,
          staleCount: staleList.length,
          neverReportedCount: fallbackList.filter((s) => s.freshness === 'never_reported').length,
          stations: fallbackList.map((s) => ({
            id: s.id,
            openAqId: s.openAqId,
            name: s.name,
            city: s.city,
            country: s.country,
            provider: s.provider,
            coordinates: s.coordinates,
            isActive: s.isActive,
            freshness: s.freshness,
            lastReportedUtc: s.lastReportedUtc,
            lastReportedLocal: s.lastReportedLocal,
            availableSensors: s.availableSensors,
          })),
        };
      }
    }

    return NextResponse.json(
      {
        total: result.total,
        activeCount: result.activeCount,
        staleCount: result.staleCount,
        neverReportedCount: result.neverReportedCount,
        stations: result.stations,
        pagination: {
          page,
          limit,
          returnedCount: result.stations.length,
          totalFound: result.total,
          hasMore: result.total > page * limit,
          isTruncated: result.total > result.stations.length,
        },
        scopeNotice: 'Delhi NCR ambient monitoring network covering New Delhi, Faridabad, Ghaziabad, Noida, Gurugram, and Greater Noida.',
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=600',
        },
      }
    );
  } catch (err: any) {
    if (err instanceof OpenAQRateLimitError) {
      return NextResponse.json(
        { error: 'OpenAQ API rate limit reached. Please try again shortly.', details: err.message },
        { status: 429, headers: { 'Retry-After': '60' } }
      );
    }

    // Graceful fallback to verified CAAQMS registry on network failure
    try {
      const fallbackList = filterVerifiedStations({ limit: 100 });
      return NextResponse.json({
        total: fallbackList.length,
        activeCount: fallbackList.filter((s) => s.isActive).length,
        staleCount: fallbackList.filter((s) => s.freshness === 'stale').length,
        neverReportedCount: fallbackList.filter((s) => s.freshness === 'never_reported').length,
        stations: fallbackList,
        pagination: {
          page: 1,
          limit: fallbackList.length,
          returnedCount: fallbackList.length,
          totalFound: fallbackList.length,
          hasMore: false,
          isTruncated: false,
        },
        notice: 'Displaying verified statutory CAAQMS network directory.',
      });
    } catch {
      return NextResponse.json(
        {
          error: 'Failed to discover monitoring stations from OpenAQ v3.',
          details: err?.message || String(err),
        },
        { status: 502 }
      );
    }
  }
}
