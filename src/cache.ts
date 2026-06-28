import type { StandingsProvider } from './providers/types.js';
import type { ProviderSnapshot } from './types.js';

/**
 * Generic TTL cache with last-good-on-error fallback. Wraps any async fetch fn.
 * Never throws: serves last good (marked stale) on error, or null if nothing yet.
 */
export class TtlCache<T> {
  private lastGood: T | null = null;
  private lastFetchMs = 0;
  private inflight: Promise<void> | null = null;

  constructor(
    private readonly fn: () => Promise<T>,
    private readonly ttlMs = 60_000,
    private readonly label = 'ttl-cache',
  ) {}

  async get(): Promise<{ value: T | null; stale: boolean }> {
    const fresh = Date.now() - this.lastFetchMs < this.ttlMs;
    if (this.lastGood && fresh) return { value: this.lastGood, stale: false };

    if (!this.inflight) {
      this.inflight = this.refresh().finally(() => {
        this.inflight = null;
      });
    }
    try {
      await this.inflight;
    } catch {
      // handled below via lastGood
    }
    if (this.lastGood) {
      return { value: this.lastGood, stale: Date.now() - this.lastFetchMs >= this.ttlMs };
    }
    return { value: null, stale: true };
  }

  private async refresh(): Promise<void> {
    try {
      this.lastGood = await this.fn();
      this.lastFetchMs = Date.now();
    } catch (err) {
      this.lastFetchMs = Date.now();
      console.error(
        `[cache] "${this.label}" fetch failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw err;
    }
  }
}

export interface CachedResult {
  snapshot: ProviderSnapshot | null;
  /** true if serving a fallback (last-good after an error, or nothing yet). */
  stale: boolean;
  /** ISO timestamp of the data being served (or of the failed attempt). */
  fetchedAt: string;
}

/**
 * Wraps a provider with a TTL cache and last-good-on-error fallback.
 * Never throws to the caller: on a provider error it serves the last good
 * payload marked `stale`, or a null snapshot (also `stale`) if nothing succeeded.
 */
export class CachedProvider {
  private lastGood: ProviderSnapshot | null = null;
  private lastFetchMs = 0;
  private inflight: Promise<void> | null = null;

  constructor(
    private readonly provider: StandingsProvider,
    private readonly ttlMs = 60_000,
  ) {}

  async get(): Promise<CachedResult> {
    const fresh = Date.now() - this.lastFetchMs < this.ttlMs;
    if (this.lastGood && fresh) {
      return { snapshot: this.lastGood, stale: false, fetchedAt: this.lastGood.fetchedAt };
    }

    // De-dupe concurrent refreshes.
    if (!this.inflight) {
      this.inflight = this.refresh().finally(() => {
        this.inflight = null;
      });
    }
    try {
      await this.inflight;
    } catch {
      // swallowed — handled below via lastGood
    }

    if (this.lastGood) {
      const stale = Date.now() - this.lastFetchMs >= this.ttlMs;
      return { snapshot: this.lastGood, stale, fetchedAt: this.lastGood.fetchedAt };
    }
    return { snapshot: null, stale: true, fetchedAt: new Date().toISOString() };
  }

  private async refresh(): Promise<void> {
    try {
      const snap = await this.provider.fetch();
      this.lastGood = snap;
      this.lastFetchMs = Date.now();
    } catch (err) {
      // Keep lastGood; record attempt time so we retry next call (not every ms).
      this.lastFetchMs = Date.now();
      console.error(
        `[cache] provider "${this.provider.name}" fetch failed: ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
      throw err;
    }
  }
}
