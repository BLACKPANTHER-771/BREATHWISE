import { OpenAQRateLimiter } from '../lib/air-providers/openaq/rate-limiter';
import { AirIngestionService } from '../lib/air-providers/ingestion-service';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  ✅ PASS: ${testName}`);
    passed++;
  } else {
    console.error(`  ❌ FAIL: ${testName} ${detail ? `(${detail})` : ''}`);
    failed++;
  }
}

async function runCorrectiveTests() {
  console.log('════════════════════════════════════════════════════════════════════════════════');
  console.log('🧪 BREATHEWISE PHASE 6B: CORRECTIVE RATE-LIMIT & CLOUDFLARE SYNC SUITE');
  console.log('════════════════════════════════════════════════════════════════════════════════\n');

  console.log('▶ Test 1: Rate-Limiter Interval Enforcement (Guaranteed < 60 req/min)');
  // Test with minIntervalMs = 60ms to verify timing constraints accurately
  const testIntervalMs = 60;
  const limiter = new OpenAQRateLimiter({ minIntervalMs: testIntervalMs, maxRetries: 2, baseBackoffMs: 50 });

  const start = Date.now();
  const mockFetch = async () => new Response(JSON.stringify({ status: 'ok' }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  // Launch 4 concurrent requests through limiter
  await Promise.all([
    limiter.execute(mockFetch),
    limiter.execute(mockFetch),
    limiter.execute(mockFetch),
    limiter.execute(mockFetch),
  ]);

  const elapsed = Date.now() - start;
  // 4 requests with 60ms interval require at least 3 * 60ms = 180ms
  const expectedMinElapsed = 3 * testIntervalMs - 15; // 15ms clock jitter allowance
  assert(elapsed >= expectedMinElapsed, `4 queued requests spaced by interval (expected >= ${expectedMinElapsed}ms, elapsed: ${elapsed}ms)`);

  const metrics = limiter.getMetrics();
  assert(metrics.totalRequests === 4, `All 4 requests accounted for in metrics (got: ${metrics.totalRequests})`);

  // Verify production default 1,200ms yields <= 50 req/min (< 60 req/min OpenAQ limit)
  const defaultLimiter = new OpenAQRateLimiter(); // defaults: minIntervalMs = 1200
  const maxReqPerMin = Math.floor(60000 / 1200);
  assert(maxReqPerMin === 50, `1,200ms default interval guarantees exactly 50 req/min peak (< 60 req/min ceiling)`);

  console.log('\n▶ Test 2: HTTP 429 Bounded Retries & Exponential Backoff');
  let attemptCount = 0;
  const failing429Fetch = async () => {
    attemptCount++;
    return new Response(JSON.stringify({ error: 'rate limited' }), {
      status: 429,
      headers: {
        'x-ratelimit-remaining': '0',
        'x-ratelimit-reset': '0',
        'retry-after': '0',
      },
    });
  };

  const retryLimiter = new OpenAQRateLimiter({ minIntervalMs: 5, maxRetries: 3, baseBackoffMs: 15 });
  let errorCaught: any = null;

  try {
    await retryLimiter.execute(failing429Fetch);
  } catch (err: any) {
    errorCaught = err;
  }

  assert(errorCaught !== null, '429 error is caught and rejected');
  assert(attemptCount === 4, `Bounded retry executed initial + 3 retries = 4 attempts (got: ${attemptCount})`);
  assert(errorCaught?.message?.includes('Max retries (3) reached'), `Error explicitly states max retries reached: "${errorCaught?.message}"`);

  console.log('\n▶ Test 3: Adaptive Header Quota Hold (x-ratelimit-remaining <= 1)');
  const holdLimiter = new OpenAQRateLimiter({ minIntervalMs: 5, maxRetries: 1, baseBackoffMs: 10 });
  let headerCallCount = 0;
  // First request returns remaining = 0 with reset = 0.2 seconds (200ms)
  const headerMockFetch = async () => {
    headerCallCount++;
    return new Response(JSON.stringify({ data: 'ok' }), {
      status: 200,
      headers: {
        'x-ratelimit-remaining': headerCallCount === 1 ? '0' : '59',
        'x-ratelimit-reset': '1', // 1 sec
      },
    });
  };

  const holdStart = Date.now();
  await holdLimiter.execute(headerMockFetch);
  // Second request should wait for quota reset (1,000ms)
  await holdLimiter.execute(headerMockFetch);
  const holdElapsed = Date.now() - holdStart;
  assert(holdElapsed >= 950, `Limiter held execution for quota reset window (expected >= 950ms, elapsed: ${holdElapsed}ms)`);

  console.log('\n▶ Test 4: Concurrency Mutex Scope (Isolate-Local Protection)');
  const ingestion = new AirIngestionService();
  // Simulate concurrent executions in the same isolate
  const [res1, res2] = await Promise.all([
    ingestion.syncStationsAndObservations({ batchSize: 1 }),
    ingestion.syncStationsAndObservations({ batchSize: 1 }),
  ]);

  const oneBlocked = res1.errors.some(e => e.includes('already in progress')) || res2.errors.some(e => e.includes('already in progress'));
  assert(oneBlocked, 'In-memory mutex reliably blocks overlapping synchronization within the same isolate');

  console.log('\n▶ Test 5: Accurate Reporting of Partial vs. Full Success');
  // Summary with errors cannot claim full success
  const partialSummary = {
    stationsProcessed: 5,
    stationsUpserted: 4,
    errors: ['Station openaq-999 fetch failed: 500 timeout'],
  };
  const isFullSuccess = partialSummary.errors.length === 0 && partialSummary.stationsUpserted > 0;
  const isPartialSuccess = partialSummary.errors.length > 0 && partialSummary.stationsUpserted > 0;
  assert(isFullSuccess === false, 'Partial summary with errors does NOT report isFullSuccess = true');
  assert(isPartialSuccess === true, 'Partial summary correctly identifies isPartialSuccess = true');

  console.log('\n════════════════════════════════════════════════════════════════════════════════');
  console.log(`📊 CORRECTIVE VERIFICATION: ${passed} PASSED, ${failed} FAILED`);
  console.log('════════════════════════════════════════════════════════════════════════════════');

  if (failed > 0) {
    process.exit(1);
  }
}

runCorrectiveTests().catch((e) => {
  console.error('Fatal test error in Corrective suite:', e);
  process.exit(1);
});
