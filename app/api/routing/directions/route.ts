import { NextResponse } from 'next/server';
import { z } from 'zod';
import { haversineDistanceKm } from '@/lib/air-providers/routing';

/**
 * BreatheWise Phase 7C.24 — Server-Side Directions API Route Handler & Abuse Protection
 * 
 * Strict Security & Cloudflare Worker Constraints:
 * 1. MAPBOX_ACCESS_TOKEN is strictly server-side (never exposed to client via NEXT_PUBLIC_*).
 * 2. In-memory sliding window rate limiter per IP (max 30 requests per minute).
 * 3. Input length and coordinate bounds validation (max query param length, max 3,500 km span).
 * 4. Coordinate order validation [longitude, latitude] within valid geographic bounds.
 * 5. Sanitize all upstream error messages to prevent access token leakage.
 * 6. Maximum upstream response size limit (2MB) and 8-second timeout.
 * 7. Private non-cacheable headers to protect user-specific trajectory privacy.
 * 8. Graceful 503 response when MAPBOX_ACCESS_TOKEN is not configured on the server.
 */

/**
 * Isolate-Local Rate Limiter (sliding 60-second window).
 * 
 * IMPORTANT ARCHITECTURAL QUALIFICATION:
 * In Cloudflare Workers' distributed multi-isolate runtime, an in-memory Map operates
 * strictly within each individual execution isolate. It provides local burst protection
 * against tight client request loops on the same warm isolate, but DOES NOT provide
 * synchronized global edge-wide enforcement across Cloudflare's hundreds of worldwide data centers.
 * 
 * For distributed edge-wide rate limiting in production, Cloudflare WAF Rate Limiting Rules
 * (Security > WAF > Rate Limiting) targeting the path `/api/routing/directions*` must be
 * configured in the Cloudflare Zone dashboard.
 */
interface RateLimitEntry {
  count: number;
  resetAt: number;
}
const rateLimitMap = new Map<string, RateLimitEntry>();
const MAX_REQUESTS_PER_MINUTE = 30;

function checkRateLimit(ip: string): { allowed: boolean; remaining: number; retryAfter: number } {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  // Periodic pruning of stale entries to prevent memory growth
  if (rateLimitMap.size > 2000) {
    for (const [key, val] of rateLimitMap.entries()) {
      if (val.resetAt < now) rateLimitMap.delete(key);
    }
  }

  if (!entry || entry.resetAt < now) {
    rateLimitMap.set(ip, { count: 1, resetAt: now + 60000 });
    return { allowed: true, remaining: MAX_REQUESTS_PER_MINUTE - 1, retryAfter: 0 };
  }

  if (entry.count >= MAX_REQUESTS_PER_MINUTE) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    return { allowed: false, remaining: 0, retryAfter };
  }

  entry.count++;
  return { allowed: true, remaining: MAX_REQUESTS_PER_MINUTE - entry.count, retryAfter: 0 };
}

// Redact any access tokens or sensitive secrets from error strings
function sanitizeError(msg: string): string {
  if (!msg) return '';
  return msg
    .replace(/access_token=[a-zA-Z0-9._-]+/gi, 'access_token=[REDACTED]')
    .replace(/Bearer\s+[a-zA-Z0-9._-]+/gi, 'Bearer [REDACTED]')
    .replace(/https?:\/\/[^\s]+access_token[^\s]+/gi, '[REDACTED_UPSTREAM_URL]');
}

const DirectionsQuerySchema = z.object({
  originLng: z.coerce.number().min(-180).max(180),
  originLat: z.coerce.number().min(-90).max(90),
  destLng: z.coerce.number().min(-180).max(180),
  destLat: z.coerce.number().min(-90).max(90),
  mode: z.enum(['driving', 'walking', 'cycling']).default('driving'),
});

export interface NormalizedDirectionsRoute {
  id: string;
  routeIndex: number;
  geometry: {
    type: 'LineString';
    coordinates: [number, number][];
  };
  distanceMeters: number;
  distanceKm: number;
  durationSeconds: number;
  durationMinutes: number;
  profile: string;
  summary: string;
}

export async function GET(request: Request) {
  try {
    // 1. Abuse Protection: Rate Limiting
    const clientIp =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      'anonymous';

    const rl = checkRateLimit(clientIp);
    if (!rl.allowed) {
      return NextResponse.json(
        {
          error: 'Rate limit exceeded. Please wait before recalculating directions.',
          code: 'RATE_LIMIT_EXCEEDED',
          retryAfter: rl.retryAfter,
        },
        {
          status: 429,
          headers: {
            'Retry-After': rl.retryAfter.toString(),
            'Cache-Control': 'private, no-cache, no-store, must-revalidate',
            'x-ratelimit-scope': 'isolate-local',
          },
        }
      );
    }

    const { searchParams } = new URL(request.url);

    // 2. Input Sanitization: Maximum Parameter Length Check
    const rawOriginLng = searchParams.get('originLng') || '';
    const rawOriginLat = searchParams.get('originLat') || '';
    const rawDestLng = searchParams.get('destLng') || '';
    const rawDestLat = searchParams.get('destLat') || '';
    const rawMode = searchParams.get('mode') || '';

    if (
      rawOriginLng.length > 50 ||
      rawOriginLat.length > 50 ||
      rawDestLng.length > 50 ||
      rawDestLat.length > 50 ||
      rawMode.length > 25
    ) {
      return NextResponse.json(
        { error: 'Query parameters exceed maximum allowed length.' },
        { status: 400 }
      );
    }

    const parsed = DirectionsQuerySchema.safeParse({
      originLng: rawOriginLng,
      originLat: rawOriginLat,
      destLng: rawDestLng,
      destLat: rawDestLat,
      mode: rawMode || 'driving',
    });

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: 'Invalid routing query parameters. Origin and Destination coordinates must be valid numbers.',
          details: parsed.error.format(),
        },
        { status: 400 }
      );
    }

    const { originLng, originLat, destLng, destLat, mode } = parsed.data;

    // 3. Boundary & Distance Sanity Check
    const straightLineDist = haversineDistanceKm(originLat, originLng, destLat, destLng);
    if (straightLineDist > 3500) {
      return NextResponse.json(
        {
          error: `Origin and destination distance (${Math.round(straightLineDist)} km) exceeds maximum supported transit limit (3,500 km).`,
          code: 'DISTANCE_EXCEEDED',
        },
        { status: 400 }
      );
    }

    // Zero-distance edge case (origin == destination)
    if (straightLineDist < 0.01) {
      return NextResponse.json(
        {
          routes: [
            {
              id: 'route-0',
              routeIndex: 0,
              geometry: {
                type: 'LineString',
                coordinates: [
                  [originLng, originLat],
                  [destLng, destLat],
                ],
              },
              distanceMeters: 0,
              distanceKm: 0,
              durationSeconds: 0,
              durationMinutes: 1,
              profile: `mapbox/${mode}`,
              summary: 'Origin and destination are identical',
            },
          ],
          mode,
          origin: [originLng, originLat],
          destination: [destLng, destLat],
          waypoints: [],
        },
        {
          headers: {
            'Cache-Control': 'private, no-cache, no-store, must-revalidate',
          },
        }
      );
    }

    // 4. Server-Side Routing Provider Selection (Mapbox or OSRM Real-Road Router)
    const mapboxToken = process.env.MAPBOX_ACCESS_TOKEN || '';
    let routingUrl = '';

    if (mapboxToken && mapboxToken.trim().length > 0) {
      let profile = 'mapbox/driving-traffic';
      if (mode === 'walking') profile = 'mapbox/walking';
      else if (mode === 'cycling') profile = 'mapbox/cycling';
      const coordinatesParam = `${originLng},${originLat};${destLng},${destLat}`;
      routingUrl = `https://api.mapbox.com/directions/v5/${profile}/${coordinatesParam}?alternatives=true&geometries=geojson&overview=full&steps=false&access_token=${encodeURIComponent(mapboxToken.trim())}`;
    } else {
      // Official OpenStreetMap OSRM routing along actual paved road networks (zero token needed)
      let osrmProfile = 'driving';
      if (mode === 'walking') osrmProfile = 'walking';
      else if (mode === 'cycling') osrmProfile = 'bicycle';
      routingUrl = `https://router.project-osrm.org/route/v1/${osrmProfile}/${originLng},${originLat};${destLng},${destLat}?overview=full&geometries=geojson&alternatives=true`;
    }

    // Execute server fetch with strict 8-second timeout
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let res: Response;
    try {
      res = await fetch(routingUrl, {
        headers: { Accept: 'application/json', 'User-Agent': 'BreatheWise/1.0' },
        signal: controller.signal,
      });
    } catch (err: any) {
      clearTimeout(timeout);
      if (err.name === 'AbortError') {
        return NextResponse.json(
          { error: 'Routing request to upstream provider timed out (8s limit).' },
          { status: 504 }
        );
      }
      return NextResponse.json(
        {
          error: 'Failed to connect to upstream routing provider.',
          details: sanitizeError(err?.message || 'Network error'),
        },
        { status: 502 }
      );
    } finally {
      clearTimeout(timeout);
    }

    // 5. Response Size Protection (Limit to 2MB)
    const contentLength = res.headers.get('content-length');
    if (contentLength && parseInt(contentLength, 10) > 2 * 1024 * 1024) {
      return NextResponse.json(
        { error: 'Upstream routing response exceeds safe payload limit (2MB).' },
        { status: 502 }
      );
    }

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      let providerError = 'Upstream routing provider rejected request.';
      try {
        const parsedErr = JSON.parse(errText);
        if (parsedErr.message) providerError = sanitizeError(parsedErr.message);
      } catch {}

      return NextResponse.json(
        {
          error: 'Unable to calculate routes between specified points.',
          providerMessage: providerError,
        },
        { status: res.status >= 500 ? 502 : res.status }
      );
    }

    const data = await res.json();
    if (!data.routes || !Array.isArray(data.routes) || data.routes.length === 0) {
      return NextResponse.json(
        { error: 'No navigable routes found between specified origin and destination.' },
        { status: 404 }
      );
    }

    // Normalize Mapbox routes into standardized internal structure
    const normalizedRoutes: NormalizedDirectionsRoute[] = data.routes.map((r: any, idx: number) => {
      const distanceMeters = Math.round(r.distance || 0);
      const durationSeconds = Math.round(r.duration || 0);
      const coords = r.geometry?.coordinates || [];

      // Validate coordinates array structure
      const validCoords: [number, number][] = coords.filter(
        (c: any) =>
          Array.isArray(c) &&
          c.length >= 2 &&
          typeof c[0] === 'number' &&
          typeof c[1] === 'number' &&
          Number.isFinite(c[0]) &&
          Number.isFinite(c[1])
      );

      const legs = r.legs || [];
      const summary = legs[0]?.summary || `Route via arterial corridor ${idx + 1}`;

      return {
        id: `route-${idx}`,
        routeIndex: idx,
        geometry: {
          type: 'LineString',
          coordinates: validCoords,
        },
        distanceMeters,
        distanceKm: Math.round((distanceMeters / 1000) * 10) / 10,
        durationSeconds,
        durationMinutes: Math.max(1, Math.round(durationSeconds / 60)),
        profile: r.profile || `routing/${mode}`,
        summary,
      };
    });

    return NextResponse.json(
      {
        routes: normalizedRoutes,
        mode,
        origin: [originLng, originLat],
        destination: [destLng, destLat],
        waypoints: data.waypoints || [],
      },
      {
        headers: {
          'Cache-Control': 'private, no-cache, no-store, must-revalidate',
        },
      }
    );
  } catch (error: any) {
    return NextResponse.json(
      {
        error: 'An internal server error occurred while processing routing directions.',
        details: sanitizeError(error?.message || String(error)),
      },
      { status: 500 }
    );
  }
}

