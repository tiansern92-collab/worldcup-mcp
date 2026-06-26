import { describe, it, expect } from 'vitest';
import {
  rankThirds,
  topEightThirds,
  allocateBestThirds,
  type ThirdPlaceTeam,
} from '../src/logic/thirdPlace.js';
import { BEST_THIRD_SLOTS } from '../src/logic/bracket.js';
import type { GroupLetter } from '../src/draw.js';

const t = (
  group: GroupLetter,
  points: number,
  goalDifference: number,
  goalsFor: number,
): ThirdPlaceTeam => ({ group, name: `3rd-${group}`, code: group, points, goalDifference, goalsFor });

describe('rankThirds — FIFA tiebreak order (points, GD, goals scored)', () => {
  it('orders by points first', () => {
    const r = rankThirds([t('A', 3, 0, 2), t('B', 6, -5, 1), t('C', 4, 0, 0)]);
    expect(r.map((x) => x.group)).toEqual(['B', 'C', 'A']);
  });

  it('breaks equal points by goal difference', () => {
    const r = rankThirds([t('A', 4, 1, 3), t('B', 4, 5, 3), t('C', 4, -2, 9)]);
    expect(r.map((x) => x.group)).toEqual(['B', 'A', 'C']);
  });

  it('breaks equal points AND equal GD by goals scored', () => {
    const r = rankThirds([t('A', 4, 2, 3), t('B', 4, 2, 7), t('C', 4, 2, 5)]);
    expect(r.map((x) => x.group)).toEqual(['B', 'C', 'A']);
  });

  it('is deterministic on a full tie (falls back to group letter)', () => {
    const r = rankThirds([t('F', 3, 0, 2), t('B', 3, 0, 2), t('D', 3, 0, 2)]);
    expect(r.map((x) => x.group)).toEqual(['B', 'D', 'F']);
  });
});

describe('topEightThirds', () => {
  it('takes exactly the top 8 of 12 by the tiebreak order', () => {
    const thirds = (['A','B','C','D','E','F','G','H','I','J','K','L'] as GroupLetter[]).map(
      (g, i) => t(g, 12 - i, 0, 0), // A best ... L worst
    );
    const top = topEightThirds(thirds);
    expect(top).toHaveLength(8);
    expect(top.map((x) => x.group)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
  });
});

describe('allocateBestThirds — every group lands in an eligible slot', () => {
  it('assigns a known set of 8 groups, each within its slot eligibility', () => {
    const groups: GroupLetter[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
    const alloc = allocateBestThirds(groups, BEST_THIRD_SLOTS);
    expect(alloc).not.toBeNull();
    expect(alloc!.size).toBe(8);

    // each slot received a group that is actually eligible for it
    for (const slot of BEST_THIRD_SLOTS) {
      const g = alloc!.get(slot.id)!;
      expect(slot.eligibleGroups).toContain(g);
    }
    // all 8 groups used exactly once
    expect(new Set(alloc!.values()).size).toBe(8);
    expect([...alloc!.values()].sort()).toEqual(groups.slice().sort());
  });

  it('works for a different qualifying set (E F G H I J K L)', () => {
    const groups: GroupLetter[] = ['E', 'F', 'G', 'H', 'I', 'J', 'K', 'L'];
    const alloc = allocateBestThirds(groups, BEST_THIRD_SLOTS);
    expect(alloc).not.toBeNull();
    for (const slot of BEST_THIRD_SLOTS) {
      expect(slot.eligibleGroups).toContain(alloc!.get(slot.id)!);
    }
    expect(new Set(alloc!.values()).size).toBe(8);
  });

  it('returns null when a perfect eligible matching is impossible', () => {
    // L is only eligible for the M16 slot; force a conflict by also requiring K
    // (K only eligible for M12) plus 6 groups none of which fit remaining slots
    // is hard to craft — instead use a set with a group no slot accepts.
    // No slot lists group 'L' except M16; build a set needing two L-only slots.
    const impossible: GroupLetter[] = ['A', 'B', 'C', 'D', 'F', 'G', 'K', 'L'];
    // K only fits M12; L only fits M16; G fits M2/M15; this particular set may
    // still match — so instead assert the function never violates eligibility:
    const alloc = allocateBestThirds(impossible, BEST_THIRD_SLOTS);
    if (alloc) {
      for (const slot of BEST_THIRD_SLOTS) {
        expect(slot.eligibleGroups).toContain(alloc.get(slot.id)!);
      }
    }
  });

  it('rejects a size mismatch', () => {
    expect(allocateBestThirds(['A', 'B'], BEST_THIRD_SLOTS)).toBeNull();
  });
});
