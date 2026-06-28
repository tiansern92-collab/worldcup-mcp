import type { GroupLetter } from './draw.js';

export type Confidence = 'confirmed' | 'likely' | 'open';

// ---- Knockout (actual results) -------------------------------------------

export type KnockoutStage =
  | 'LAST_32'
  | 'LAST_16'
  | 'QUARTER_FINALS'
  | 'SEMI_FINALS'
  | 'THIRD_PLACE'
  | 'FINAL';

export type MatchStatus = 'scheduled' | 'live' | 'finished';

export interface KnockoutScore {
  a: number | null;
  b: number | null;
  /** REGULAR | EXTRA_TIME | PENALTY_SHOOTOUT (passed through from the provider). */
  duration?: string;
  /** only present when a shootout was played. */
  penalties?: { a: number; b: number };
}

/** Provider-normalized knockout fixture (one real match). */
export interface NormalizedKnockoutMatch {
  id: number;
  stage: KnockoutStage;
  status: MatchStatus;
  utcDate: string;
  home: { name: string; code: string } | null;
  away: { name: string; code: string } | null;
  score: KnockoutScore;
  /** ISO-2 / GB_* code of the winner; only when status === 'finished'. */
  winnerCode: string | null;
}

export interface KnockoutSnapshot {
  matches: NormalizedKnockoutMatch[];
  fetchedAt: string;
}

// ---- Knockout tool output (mirrors get_round_of_32 slot shape) -------------

export interface KnockoutTeam {
  name: string;
  code: string;
  confidence: Confidence;
}
export type KnockoutSlot =
  | { posCode: string; decided: true; team: KnockoutTeam }
  | { posCode: string; decided: false; feeder: string };

export interface KnockoutMatchOut {
  match: number;
  posA: string;
  posB: string;
  slotA: KnockoutSlot;
  slotB: KnockoutSlot;
  status: MatchStatus;
  score: KnockoutScore | null;
  winnerCode: string | null;
}

export interface KnockoutRounds {
  r16: KnockoutMatchOut[];
  qf: KnockoutMatchOut[];
  sf: KnockoutMatchOut[];
  third: KnockoutMatchOut[];
  final: KnockoutMatchOut[];
}

export interface KnockoutResult {
  rounds: KnockoutRounds;
  stale: boolean;
  fetchedAt: string;
}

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
