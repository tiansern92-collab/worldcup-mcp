import type { GroupLetter } from '../draw.js';

/** A third-placed team with the fields needed for the FIFA tiebreak order. */
export interface ThirdPlaceTeam {
  group: GroupLetter;
  name: string;
  code: string;
  points: number;
  goalDifference: number;
  goalsFor: number;
}

/**
 * Rank third-placed teams by the FIFA group-stage tiebreak order:
 *   1) points  2) goal difference  3) goals scored.
 * Group letter is used only as a final deterministic tiebreak so the result is
 * stable (real FIFA would draw lots; we never need that for slotting).
 */
export function rankThirds(thirds: ThirdPlaceTeam[]): ThirdPlaceTeam[] {
  return thirds.slice().sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.goalDifference !== a.goalDifference)
      return b.goalDifference - a.goalDifference;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.group.localeCompare(b.group);
  });
}

/** The top 8 third-placed teams that advance to the Round of 32. */
export function topEightThirds(thirds: ThirdPlaceTeam[]): ThirdPlaceTeam[] {
  return rankThirds(thirds).slice(0, 8);
}

export interface BestThirdSlot {
  /** bracket slot id, e.g. "M1". */
  id: string;
  /** groups whose third-placed team this slot may receive. */
  eligibleGroups: GroupLetter[];
}

/**
 * Allocate the 8 qualifying third-place groups to the 8 best-third bracket slots,
 * honoring each slot's `eligibleGroups`. Each group fills exactly one slot.
 *
 * NOTE ON METHOD: FIFA publishes a fixed lookup table keyed by *which* 8 of the
 * 12 groups produced a qualifying third (C(12,8) = 495 rows). Rather than embed
 * that table verbatim, we solve the same constraint it encodes — a perfect
 * bipartite matching of groups to slots subject to eligibility — deterministically
 * (slots in M-order, groups alphabetical, augmenting-path matching). This always
 * yields a VALID assignment (every group lands in an eligible slot). For some of
 * the 495 combinations the specific group->slot pairing may differ from FIFA's
 * printed table while remaining eligibility-correct; see README "Known limitations".
 *
 * @returns Map slotId -> group, or null if no perfect matching exists.
 */
export function allocateBestThirds(
  qualifyingGroups: GroupLetter[],
  slots: BestThirdSlot[],
): Map<string, GroupLetter> | null {
  if (qualifyingGroups.length !== slots.length) return null;

  const groups = [...qualifyingGroups].sort((a, b) => a.localeCompare(b));
  const orderedSlots = [...slots]; // keep given (M) order

  // slotIndex -> groupIndex
  const matchSlotToGroup = new Array<number>(orderedSlots.length).fill(-1);
  // groupIndex -> slotIndex
  const matchGroupToSlot = new Array<number>(groups.length).fill(-1);

  const eligible = orderedSlots.map((slot) =>
    groups.map((g) => slot.eligibleGroups.includes(g)),
  );

  const tryAssign = (slotIdx: number, seen: boolean[]): boolean => {
    for (let g = 0; g < groups.length; g++) {
      if (!eligible[slotIdx]![g] || seen[g]) continue;
      seen[g] = true;
      const occupant = matchGroupToSlot[g]!;
      if (occupant === -1 || tryAssign(occupant, seen)) {
        matchSlotToGroup[slotIdx] = g;
        matchGroupToSlot[g] = slotIdx;
        return true;
      }
    }
    return false;
  };

  for (let s = 0; s < orderedSlots.length; s++) {
    const seen = new Array<boolean>(groups.length).fill(false);
    if (!tryAssign(s, seen)) return null; // no perfect matching
  }

  const result = new Map<string, GroupLetter>();
  for (let s = 0; s < orderedSlots.length; s++) {
    result.set(orderedSlots[s]!.id, groups[matchSlotToGroup[s]!]!);
  }
  return result;
}
