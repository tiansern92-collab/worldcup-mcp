import type { GroupLetter } from '../draw.js';
import type { GroupStandings, Confidence } from '../types.js';
import {
  allocateBestThirds,
  topEightThirds,
  type BestThirdSlot,
  type ThirdPlaceTeam,
} from './thirdPlace.js';

/** A position in the bracket: either a fixed group rank, or a best-third pool. */
export type PosSpec =
  | { kind: 'rank'; code: string; group: GroupLetter; rank: 1 | 2 }
  | { kind: 'third'; code: string; slotId: string; eligibleGroups: GroupLetter[] };

interface BracketMatch {
  match: number;
  a: PosSpec;
  b: PosSpec;
}

function rank(rk: 1 | 2, group: GroupLetter): PosSpec {
  return { kind: 'rank', code: `${rk}${group}`, group, rank: rk };
}
function third(slotId: string, eligibleGroups: GroupLetter[]): PosSpec {
  return {
    kind: 'third',
    code: `3 ${eligibleGroups.join('/')}`,
    slotId,
    eligibleGroups,
  };
}

/**
 * Official 2026 R32 position map. Positions are FIXED by the draw; only the
 * teams that fill them change. Match order 1..16 matches the prompt contract.
 */
export const BRACKET: BracketMatch[] = [
  { match: 1, a: rank(1, 'E'), b: third('M1', ['A', 'B', 'C', 'D', 'F']) },
  { match: 2, a: rank(1, 'I'), b: third('M2', ['C', 'D', 'F', 'G', 'H']) },
  { match: 3, a: rank(2, 'A'), b: rank(2, 'B') },
  { match: 4, a: rank(1, 'F'), b: rank(2, 'C') },
  { match: 5, a: rank(2, 'K'), b: rank(2, 'L') },
  { match: 6, a: rank(1, 'H'), b: rank(2, 'J') },
  { match: 7, a: rank(1, 'D'), b: third('M7', ['B', 'E', 'F', 'I', 'J']) },
  { match: 8, a: rank(1, 'G'), b: third('M8', ['A', 'E', 'H', 'I', 'J']) },
  { match: 9, a: rank(1, 'C'), b: rank(2, 'F') },
  { match: 10, a: rank(2, 'E'), b: rank(2, 'I') },
  { match: 11, a: rank(1, 'A'), b: third('M11', ['C', 'E', 'F', 'H', 'I']) },
  { match: 12, a: rank(1, 'L'), b: third('M12', ['E', 'H', 'I', 'J', 'K']) },
  { match: 13, a: rank(1, 'J'), b: rank(2, 'H') },
  { match: 14, a: rank(2, 'D'), b: rank(2, 'G') },
  { match: 15, a: rank(1, 'B'), b: third('M15', ['E', 'F', 'G', 'I', 'J']) },
  { match: 16, a: rank(1, 'K'), b: third('M16', ['D', 'E', 'I', 'J', 'L']) },
];

/** The 8 best-third bracket slots, in match order. */
export const BEST_THIRD_SLOTS: BestThirdSlot[] = BRACKET.flatMap((m) =>
  [m.a, m.b].filter((p): p is Extract<PosSpec, { kind: 'third' }> => p.kind === 'third'),
).map((p) => ({ id: p.slotId, eligibleGroups: p.eligibleGroups }));

// ---- Output slot shapes (match the tool contract exactly) ------------------

export interface DecidedSlot {
  posCode: string;
  decided: true;
  team: { name: string; code: string; confidence: Confidence };
}
export interface UndecidedSlot {
  posCode: string;
  decided: false;
  eligibleGroups: GroupLetter[];
}
export type Slot = DecidedSlot | UndecidedSlot;

export interface RoundOf32Match {
  match: number;
  posA: string;
  posB: string;
  slotA: Slot;
  slotB: Slot;
}

function groupStarted(rows: GroupStandings[GroupLetter]): boolean {
  return rows.some((r) => r.played > 0);
}

/**
 * Resolve every R32 position against the current standings.
 *
 * - rank (1x/2x) slot: decided once the group has begun, naming the current
 *   holder of that exact rank and carrying its confidence (the caveat lives in
 *   `confidence`); undecided (eligibleGroups:[group]) before any game is played.
 * - best-third slot: stays undecided (eligibleGroups = the pool) until the group
 *   stage is COMPLETE; then the FIFA tiebreak picks the top 8 thirds and the
 *   eligibility-honoring allocation maps each to its slot.
 */
export function resolveRoundOf32(
  standings: GroupStandings,
  groupStageComplete: boolean,
): RoundOf32Match[] {
  // Pre-compute best-third allocation once (only meaningful when complete).
  let allocation: Map<string, GroupLetter> | null = null;
  if (groupStageComplete) {
    const thirds: ThirdPlaceTeam[] = [];
    for (const g of Object.keys(standings) as GroupLetter[]) {
      const r3 = standings[g].find((r) => r.rank === 3);
      if (r3) {
        thirds.push({
          group: g,
          name: r3.name,
          code: r3.code,
          points: r3.points,
          goalDifference: r3.goalDifference,
          goalsFor: r3.goalsFor,
        });
      }
    }
    const top8 = topEightThirds(thirds);
    if (top8.length === 8) {
      allocation = allocateBestThirds(
        top8.map((t) => t.group),
        BEST_THIRD_SLOTS,
      );
    }
  }

  const resolvePos = (p: PosSpec): Slot => {
    if (p.kind === 'rank') {
      const rows = standings[p.group];
      const occupant = rows.find((r) => r.rank === p.rank);
      if (occupant && groupStarted(rows)) {
        return {
          posCode: p.code,
          decided: true,
          team: {
            name: occupant.name,
            code: occupant.code,
            confidence: occupant.confidence,
          },
        };
      }
      return { posCode: p.code, decided: false, eligibleGroups: [p.group] };
    }

    // best-third slot
    const group = allocation?.get(p.slotId);
    if (groupStageComplete && group) {
      const r3 = standings[group].find((r) => r.rank === 3);
      if (r3) {
        return {
          posCode: p.code,
          decided: true,
          team: { name: r3.name, code: r3.code, confidence: 'confirmed' },
        };
      }
    }
    return {
      posCode: p.code,
      decided: false,
      eligibleGroups: p.eligibleGroups,
    };
  };

  return BRACKET.map((m) => ({
    match: m.match,
    posA: m.a.code,
    posB: m.b.code,
    slotA: resolvePos(m.a),
    slotB: resolvePos(m.b),
  }));
}
