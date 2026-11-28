/**
 * Centralized Rate Limiter & Request Scheduler for OpenAQ API v3
 * 
 * Strict Phase 6B Rate-Limit Safeguards:
 * 1. OpenAQ Standard Tier Limit: 60 requests per minute (60s sliding window).
 * 2. Conservative Interval: Enforces a minimum spacing of at least 1,200ms between requests,
 *    capping peak outbound throughput at 50 requests/min (~17% safety margin).
 * 3. Centralized FIFO Queue: Serializes concurrent and paginated requests across all callers.
 * 4. Header-Adaptive Throttling: Reads `x-ratelimit-remaining` and `x-ratelimit-reset`.
 *    Pauses queue if remaining quota <= 1.
 * 5. Bounded Retries: On HTTP 429, honors `Retry-After` header with exponential backoff
 *    up to a strict maximum of 3 retries (never retries indefinitely).
 */

export interface RateLimiterOptions {
  minIntervalMs?: number; // default: 1200ms (~50 req/min, < 60 limit)
  maxRetries?: number; // default: 3
  baseBackoffMs?: number; // default: 1500ms
}

export interface RateLimiterMetrics {
  totalRequests: number;
  totalRetries: number;
  totalThrottledMs: number;
  lastRequestTimeMs: number;
  quotaRemaining: number | null;
  quotaResetSeconds: number | null;
}

export class OpenAQRateLimiter {
  private minIntervalMs: number;
  private maxRetries: number;
  private baseBackoffMs: number;

  private lastRequestTimeMs = 0;
  private queue: Promise<void> = Promise.resolve();

  // Metrics & Observability
  private totalRequests = 0;
  private totalRetries = 0;
  private totalThrottledMs = 0;
  private quotaRemaining: number | null = null;
  private quotaResetSeconds: number | null = null;

  constructor(options: RateLimiterOptions = {}) {
    this.minIntervalMs = options.minIntervalMs ?? 1200;
    this.maxRetries = options.maxRetries ?? 3;
    this.baseBackoffMs = options.baseBackoffMs ?? 1500;
  }

  /**
   * Safe sleep helper
   */
  private sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Enqueues an outbound fetch operation, guaranteeing that requests execute sequentially
   * with at least minIntervalMs elapsed between them and adaptive header throttling applied.
   * Uses an internal retry loop to prevent recursive queue deadlock.
   */
  async execute<T>(fn: () => Promise<Response>): Promise<{ data: T; response: Response }> {
    return new Promise<{ data: T; response: Response }>((resolve, reject) => {
      this.queue = this.queue
        .catch(() => {}) // Prevent previous error from poisoning the queue
        .then(async () => {
          let retryAttempt = 0;
          while (true) {
            try {
              const now = Date.now();
              const elapsed = now - this.lastRequestTimeMs;
              let waitMs = 0;

              // 1. Minimum interval spacing
              if (elapsed < this.minIntervalMs) {
                waitMs = this.minIntervalMs - elapsed;
              }

              // 2. Adaptive header quota hold: If last response reported quota exhausted
              if (
                this.quotaRemaining !== null &&
                this.quotaRemaining <= 1 &&
                this.quotaResetSeconds &&
                this.quotaResetSeconds > 0
              ) {
                const quotaWaitMs = this.quotaResetSeconds * 1000;
                waitMs = Math.max(waitMs, quotaWaitMs);
              }

              if (waitMs > 0) {
                this.totalThrottledMs += waitMs;
                await this.sleep(waitMs);
              }

              this.lastRequestTimeMs = Date.now();
              this.totalRequests++;

              const res = await fn();

              // 3. Update rate-limit headers from response
              const remainingHdr = res.headers.get('x-ratelimit-remaining');
              const resetHdr = res.headers.get('x-ratelimit-reset');

              if (remainingHdr !== null) {
                this.quotaRemaining = parseInt(remainingHdr, 10);
              }
              if (resetHdr !== null) {
                this.quotaResetSeconds = parseInt(resetHdr, 10);
              }

              // 4. Handle HTTP 429 Too Many Requests with bounded backoff
              if (res.status === 429) {
                if (retryAttempt >= this.maxRetries) {
                  const resetSec = resetHdr || '60';
                  reject(
                    new Error(
                      `OpenAQ rate limit exceeded (HTTP 429). Max retries (${this.maxRetries}) reached. Resets in ${resetSec}s.`
                    )
                  );
                  return;
                }

                this.totalRetries++;
                retryAttempt++;
                const retryAfterHdr = res.headers.get('retry-after');
                const retryAfterSec = retryAfterHdr
                  ? parseInt(retryAfterHdr, 10)
                  : this.quotaResetSeconds || 60;
                const backoffMs = Math.max(
                  retryAfterSec * 1000,
                  this.baseBackoffMs * Math.pow(2, retryAttempt - 1)
                );

                this.totalThrottledMs += backoffMs;
                await this.sleep(backoffMs);
                continue; // Loop and retry safely within the same queue turn
              }

              if (!res.ok) {
                const errText = await res.text().catch(() => '');
                reject(new Error(`OpenAQ API error (${res.status}): ${errText || res.statusText}`));
                return;
              }

              const json = await res.json();
              resolve({ data: json as T, response: res });
              return;
            } catch (err) {
              reject(err);
              return;
            }
          }
        });
    });
  }

  /**
   * Returns current rate-limiter operational metrics
   */
  getMetrics(): RateLimiterMetrics {
    return {
      totalRequests: this.totalRequests,
      totalRetries: this.totalRetries,
      totalThrottledMs: this.totalThrottledMs,
      lastRequestTimeMs: this.lastRequestTimeMs,
      quotaRemaining: this.quotaRemaining,
      quotaResetSeconds: this.quotaResetSeconds,
    };
  }

  /**
   * Resets metrics (for testing)
   */
  resetMetrics(): void {
    this.totalRequests = 0;
    this.totalRetries = 0;
    this.totalThrottledMs = 0;
    this.lastRequestTimeMs = 0;
    this.quotaRemaining = null;
    this.quotaResetSeconds = null;
  }
}

// Global shared singleton rate limiter instance across all OpenAQProvider instances
export const sharedOpenAQRateLimiter = new OpenAQRateLimiter({
  minIntervalMs: 1200, // 1200ms -> 50 req/min peak (< 60 req/min limit)
  maxRetries: 3,
  baseBackoffMs: 1500,
});
