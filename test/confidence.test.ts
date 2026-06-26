import { describe, it, expect } from 'vitest';
import { classifyGroup, type MinimalRow } from '../src/logic/confidence.js';

const row = (points: number, played: number, rank: number): MinimalRow => ({
  points,
  played,
  rank,
});

describe('classifyGroup — confidence classifier', () => {
  it('marks a mathematically safe leader confirmed and a catchable one likely', () => {
    // 2 games played (1 remaining each). Round-robin of 4, 3 games per team.
    // Leader on 6 with 1 game left → ceil 9, floor 6.
    // 2nd on 4 → ceil 7. 3rd on 1 → ceil 4. 4th on 1 → ceil 4.
    // Leader: others' ceilings (7,4,4) — only one (7) reaches >= leader floor(6),
    //         and leader can't be passed by the two on 1 (ceil 4 < 6). But 2nd
    //         (ceil 7 > 6) overlaps → leader NOT locked at rank1 → likely.
    const rows = [row(6, 2, 1), row(4, 2, 2), row(1, 2, 3), row(1, 2, 4)];
    const res = classifyGroup(rows);
    expect(res[0]).toBe('likely'); // leads but catchable for exact position
    expect(res[1]).toBe('likely'); // qualifying slot, not locked
    expect(res[2]).toBe('open');
    expect(res[3]).toBe('open');
  });

  it('confirms an unreachable leader', () => {
    // Leader 9 (played 3, done). 2nd on 3 with 1 left → ceil 6 < 9 → leader locked.
    // Use played=2 for leader with floor already unbeatable:
    // Leader 7 played2 floor7; others max: 3+3=6, 3+3=6, 0 → all ceil<7 → locked.
    const rows = [row(7, 2, 1), row(3, 2, 2), row(3, 2, 3), row(0, 2, 4)];
    const res = classifyGroup(rows);
    expect(res[0]).toBe('confirmed'); // floor 7 > everyone's ceiling 6
  });

  it('marks all teams confirmed once the group is complete', () => {
    const rows = [row(9, 3, 1), row(6, 3, 2), row(3, 3, 3), row(0, 3, 4)];
    expect(classifyGroup(rows)).toEqual(['confirmed', 'confirmed', 'confirmed', 'confirmed']);
  });

  it('treats a final-points tie as not-separated until games are done', () => {
    // Two teams could both finish on 6: rank1 on 6 played2 (floor6,ceil9),
    // rank2 on 3 played2 (floor3, ceil6) → ceil6 not < floor6 → overlap → not locked.
    const rows = [row(6, 2, 1), row(3, 2, 2), row(3, 2, 3), row(0, 2, 4)];
    const res = classifyGroup(rows);
    expect(res[0]).toBe('likely');
  });

  it('never returns confirmed for a contested top-2 slot', () => {
    const rows = [row(4, 2, 1), row(4, 2, 2), row(3, 2, 3), row(3, 2, 4)];
    const res = classifyGroup(rows);
    expect(res.every((c) => c !== 'confirmed')).toBe(true);
  });
});
