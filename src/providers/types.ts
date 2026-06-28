import type { ProviderSnapshot, KnockoutSnapshot } from '../types.js';

/**
 * Single seam the rest of the server depends on. Swap the source by
 * implementing this interface in src/providers/<name>.ts — no tool code changes.
 */
export interface StandingsProvider {
  /** human-readable id, e.g. "football-data.org". */
  readonly name: string;
  /**
   * Fetch a fresh normalized snapshot from the live source.
   * MUST throw on failure (the cache layer handles stale fallback).
   */
  fetch(): Promise<ProviderSnapshot>;
  /**
   * Optional: fetch the knockout-stage fixtures/results from the SAME source.
   * Providers that can't supply knockout data simply omit this; the knockout
   * tool then returns an all-placeholder tree. MUST throw on failure.
   */
  fetchKnockout?(): Promise<KnockoutSnapshot>;
}
