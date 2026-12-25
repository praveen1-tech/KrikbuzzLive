/**
 * In-memory sliding-window rate limiter (default: 5 events per 10 seconds).
 */
class SlidingWindowRateLimiter {
  constructor({ maxRequests = 5, windowMs = 10000 } = {}) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.buckets = new Map();
  }

  consume(key, now = Date.now()) {
    const cutoff = now - this.windowMs;
    const timestamps = (this.buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (timestamps.length >= this.maxRequests) {
      this.buckets.set(key, timestamps);
      const retryAfterMs = Math.max(1, timestamps[0] + this.windowMs - now);
      return { allowed: false, retryAfterMs, remaining: 0 };
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
    return {
      allowed: true,
      retryAfterMs: 0,
      remaining: this.maxRequests - timestamps.length,
    };
  }

  reset() {
    this.buckets.clear();
  }
}

module.exports = {
  SlidingWindowRateLimiter,
};
