import type { GroupLetter } from './draw.js';

export type Confidence = 'confirmed' | 'likely' | 'open';

/** A normalized standings row, provider-agnostic. */
export interface TeamStanding {
  name: string;
  /** ISO-2 (e.g. "BR") or GB_ENG / GB_SCT. */
  code: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  /** 1-based rank within the group. */
  rank: number;
  confidence: Confidence;
}

export type GroupStandings = Record<GroupLetter, TeamStanding[]>;

/**
 * Raw, provider-normalized snapshot BEFORE confidence/derived logic is applied.
 * Providers return this; the logic layer enriches it.
 */
export interface ProviderSnapshot {
  /** group letter -> rows ordered rank 1..4 (with provider-given played/points/etc.) */
  groups: Record<GroupLetter, RawRow[]>;
  /** true once every group game is finished (all teams played 3). */
  groupStageComplete: boolean;
  /** ISO timestamp when fetched from the live source. */
  fetchedAt: string;
}

/** A standings row from the provider, pre-confidence. */
export interface RawRow {
  name: string;
  code: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  rank: number;
}
