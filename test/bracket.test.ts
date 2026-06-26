import { describe, it, expect } from 'vitest';
import { resolveRoundOf32, BRACKET } from '../src/logic/bracket.js';
import { GROUP_LETTERS, DRAW, type GroupLetter } from '../src/draw.js';
import type { GroupStandings, TeamStanding, Confidence } from '../src/types.js';

/** Build standings from the draw with a per-group [pts...] for ranks 1..4. */
function build(
  perGroup: (g: GroupLetter) => { points: number; played: number; gd: number; gf: number }[],
  confidence: Confidence = 'open',
): GroupStandings {
  const out = {} as GroupStandings;
  for (const g of GROUP_LETTERS) {
    const teams = DRAW.filter((d) => d.group === g);
    const specs = perGroup(g);
    out[g] = teams.map<TeamStanding>((tm, i) => {
      const s = specs[i]!;
      return {
        name: tm.name,
        code: tm.code,
        played: s.played,
        won: 0,
        drawn: 0,
        lost: 0,
        goalsFor: s.gf,
        goalsAgainst: s.gf - s.gd,
        goalDifference: s.gd,
        points: s.points,
        rank: i + 1,
        confidence,
      };
    });
  }
  return out;
}

const FINAL = (g: GroupLetter) => [
  { points: 9, played: 3, gd: 5, gf: 7 },
  { points: 6, played: 3, gd: 2, gf: 5 },
  // third place strength varies by group so we get a clear top-8
  { points: 3 + (g.charCodeAt(0) % 4), played: 3, gd: g.charCodeAt(0) % 3, gf: 4 },
  { points: 0, played: 3, gd: -6, gf: 1 },
];

describe('resolveRoundOf32 — structure', () => {
  it('always returns 16 matches with the fixed position labels', () => {
    const s = build(() => [
      { points: 0, played: 0, gd: 0, gf: 0 },
      { points: 0, played: 0, gd: 0, gf: 0 },
      { points: 0, played: 0, gd: 0, gf: 0 },
      { points: 0, played: 0, gd: 0, gf: 0 },
    ]);
    const m = resolveRoundOf32(s, false);
    expect(m).toHaveLength(16);
    expect(m.map((x) => x.posA)).toEqual(BRACKET.map((b) => b.a.code));
    expect(m.map((x) => x.posB)).toEqual(BRACKET.map((b) => b.b.code));
  });
});

describe('resolveRoundOf32 — pre-tournament (no games played)', () => {
  const s = build(() => [
    { points: 0, played: 0, gd: 0, gf: 0 },
    { points: 0, played: 0, gd: 0, gf: 0 },
    { points: 0, played: 0, gd: 0, gf: 0 },
    { points: 0, played: 0, gd: 0, gf: 0 },
  ]);
  const m = resolveRoundOf32(s, false);

  it('leaves rank slots undecided with the group as the only eligible group', () => {
    const m1 = m[0]!; // 1E vs 3(A/B/C/D/F)
    expect(m1.slotA.decided).toBe(false);
    if (!m1.slotA.decided) expect(m1.slotA.eligibleGroups).toEqual(['E']);
  });

  it('leaves best-third slots undecided with the full pool', () => {
    const m1 = m[0]!;
    expect(m1.slotB.decided).toBe(false);
    if (!m1.slotB.decided)
      expect(m1.slotB.eligibleGroups).toEqual(['A', 'B', 'C', 'D', 'F']);
  });
});

describe('resolveRoundOf32 — in progress (started, not complete)', () => {
  const s = build(
    () => [
      { points: 6, played: 2, gd: 4, gf: 5 },
      { points: 4, played: 2, gd: 1, gf: 3 },
      { points: 1, played: 2, gd: -1, gf: 2 },
      { points: 0, played: 2, gd: -4, gf: 1 },
    ],
    'likely',
  );
  const m = resolveRoundOf32(s, false);

  it('names the current holder of a rank slot with its confidence', () => {
    const m1 = m[0]!; // slotA = 1E → winner of group E
    expect(m1.slotA.decided).toBe(true);
    if (m1.slotA.decided) {
      const winnerE = DRAW.find((d) => d.group === 'E')!; // first listed = rank1 here
      expect(m1.slotA.team.name).toBe(winnerE.name);
      expect(m1.slotA.team.confidence).toBe('likely');
    }
  });

  it('still leaves best-third slots undecided until the stage is complete', () => {
    expect(m[0]!.slotB.decided).toBe(false);
  });
});

describe('resolveRoundOf32 — group stage complete', () => {
  const s = build(FINAL, 'confirmed');
  const m = resolveRoundOf32(s, true);

  const groupOfCode = (code: string): GroupLetter | undefined =>
    DRAW.find((d) => d.code === code)?.group;

  it('decides every best-third slot with an eligible group third-placer', () => {
    let decidedThirds = 0;
    for (const match of m) {
      for (const [pos, slot] of [
        [match.posA, match.slotA] as const,
        [match.posB, match.slotB] as const,
      ]) {
        if (pos.startsWith('3')) {
          expect(slot.decided).toBe(true);
          if (slot.decided) {
            decidedThirds++;
            const groupLetter = groupOfCode(slot.team.code)!;
            const pool = pos.replace('3 ', '').split('/');
            expect(pool).toContain(groupLetter);
          }
        }
      }
    }
    expect(decidedThirds).toBe(8);
  });

  it('marks all decided teams confirmed when complete', () => {
    for (const match of m) {
      for (const slot of [match.slotA, match.slotB]) {
        if (slot.decided) expect(slot.team.confidence).toBe('confirmed');
      }
    }
  });
});
