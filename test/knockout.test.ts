import { describe, it, expect } from 'vitest';
import { buildKnockout } from '../src/logic/knockout.js';
import { normalizeKnockout } from '../src/providers/footballData.js';
import type { RoundOf32Match } from '../src/logic/bracket.js';
import type { NormalizedKnockoutMatch, KnockoutStage } from '../src/types.js';

/** 16 R32 ties, teams coded T1..T32; slotA=T(2i+1), slotB=T(2i+2). */
function r32Fixture(): RoundOf32Match[] {
  const out: RoundOf32Match[] = [];
  for (let i = 0; i < 16; i++) {
    const a = `T${2 * i + 1}`;
    const b = `T${2 * i + 2}`;
    out.push({
      match: i + 1,
      posA: a,
      posB: b,
      slotA: { posCode: a, decided: true, team: { name: a, code: a, confidence: 'confirmed' } },
      slotB: { posCode: b, decided: true, team: { name: b, code: b, confidence: 'confirmed' } },
    });
  }
  return out;
}

let nextId = 1000;
function ko(
  stage: KnockoutStage,
  a: string | null,
  b: string | null,
  winner?: string,
  scoreA = 1,
  scoreB = 0,
): NormalizedKnockoutMatch {
  const finished = !!winner;
  return {
    id: nextId++,
    stage,
    status: finished ? 'finished' : 'scheduled',
    utcDate: '2026-07-01T00:00:00Z',
    home: a ? { name: a, code: a } : null,
    away: b ? { name: b, code: b } : null,
    score: { a: finished ? scoreA : null, b: finished ? scoreB : null, duration: 'REGULAR' },
    winnerCode: winner ?? null,
  };
}

describe('buildKnockout — all scheduled (no knockout played)', () => {
  const rounds = buildKnockout(r32Fixture(), []);
  it('returns the right node counts', () => {
    expect(rounds.r16).toHaveLength(8);
    expect(rounds.qf).toHaveLength(4);
    expect(rounds.sf).toHaveLength(2);
    expect(rounds.final).toHaveLength(1);
    expect(rounds.third).toHaveLength(1);
  });
  it('leaves every slot a placeholder with a feeder label', () => {
    for (const m of [...rounds.r16, ...rounds.qf, ...rounds.sf, ...rounds.final]) {
      expect(m.slotA.decided).toBe(false);
      expect(m.slotB.decided).toBe(false);
      if (!m.slotA.decided) expect(typeof m.slotA.feeder).toBe('string');
      expect(m.status).toBe('scheduled');
      expect(m.winnerCode).toBeNull();
    }
  });
  it('uses official match numbers', () => {
    expect(rounds.r16.map((m) => m.match)).toEqual([89, 90, 93, 94, 91, 92, 95, 96]);
    expect(rounds.qf.map((m) => m.match)).toEqual([97, 98, 99, 100]);
    expect(rounds.sf.map((m) => m.match)).toEqual([101, 102]);
    expect(rounds.final[0]!.match).toBe(104);
    expect(rounds.third[0]!.match).toBe(103);
  });
});

describe('buildKnockout — partially played (R32 done, one R16 done)', () => {
  // R32: odd-coded team wins each tie -> winners T1,T3,T5,...,T31
  const r32matches = Array.from({ length: 16 }, (_, i) =>
    ko('LAST_32', `T${2 * i + 1}`, `T${2 * i + 2}`, `T${2 * i + 1}`),
  );
  // R16 node 0 is between R32 winners of M1 (T1) and M2 (T3) -> T1 wins
  const r16done = ko('LAST_16', 'T1', 'T3', 'T1');
  const rounds = buildKnockout(r32Fixture(), [...r32matches, r16done]);

  it('fills R16 participants from R32 winners', () => {
    const m = rounds.r16[0]!;
    expect(m.slotA.decided && m.slotA.team.code).toBe('T1');
    expect(m.slotB.decided && m.slotB.team.code).toBe('T3');
  });
  it('marks the played R16 finished with the right winner; others scheduled', () => {
    expect(rounds.r16[0]!.status).toBe('finished');
    expect(rounds.r16[0]!.winnerCode).toBe('T1');
    expect(rounds.r16[1]!.status).toBe('scheduled');
    expect(rounds.r16[1]!.winnerCode).toBeNull();
  });
  it('propagates: QF0 slotA is the finished R16 winner, slotB still a placeholder', () => {
    const qf0 = rounds.qf[0]!;
    expect(qf0.slotA.decided && qf0.slotA.team.code).toBe('T1');
    expect(qf0.slotB.decided).toBe(false); // R16 #90 not yet played
  });
});

describe('buildKnockout — fully played (champion propagates to the final)', () => {
  // Always the lower-coded team wins, all the way down -> champion T1.
  const matches: NormalizedKnockoutMatch[] = [];
  const win = (a: string, b: string) => (Number(a.slice(1)) < Number(b.slice(1)) ? a : b);

  // R32
  const r32w: string[] = [];
  for (let i = 0; i < 16; i++) {
    const a = `T${2 * i + 1}`, b = `T${2 * i + 2}`;
    const w = win(a, b);
    matches.push(ko('LAST_32', a, b, w));
    r32w.push(w);
  }
  const advance = (prev: string[], stage: KnockoutStage): string[] => {
    const next: string[] = [];
    for (let j = 0; j < prev.length / 2; j++) {
      const a = prev[2 * j]!, b = prev[2 * j + 1]!, w = win(a, b);
      matches.push(ko(stage, a, b, w));
      next.push(w);
    }
    return next;
  };
  const r16w = advance(r32w, 'LAST_16');
  const qfw = advance(r16w, 'QUARTER_FINALS');
  const sfw = advance(qfw, 'SEMI_FINALS');
  // third place between the two SF losers
  const sfLosers = [sfw[0] === 'T1' ? qfw.find((t) => t !== sfw[0]) : sfw[0]]; // not critical
  matches.push(ko('FINAL', sfw[0]!, sfw[1]!, win(sfw[0]!, sfw[1]!)));

  const rounds = buildKnockout(r32Fixture(), matches);

  it('crowns the overall lowest-coded team in the final', () => {
    const f = rounds.final[0]!;
    expect(f.status).toBe('finished');
    expect(f.winnerCode).toBe('T1');
    expect(f.slotA.decided && f.slotB.decided).toBe(true);
  });
  it('has both semi-finals finished with correct winners', () => {
    expect(rounds.sf.every((m) => m.status === 'finished')).toBe(true);
    expect(rounds.sf.map((m) => m.winnerCode)).toEqual([sfw[0], sfw[1]]);
  });
  void sfLosers;
});

describe('normalizeKnockout — provider mapping', () => {
  it('maps status, score, winner and filters to knockout stages', () => {
    const raw = [
      { id: 1, stage: 'GROUP_STAGE', status: 'FINISHED', utcDate: 'x', homeTeam: null, awayTeam: null, score: { winner: null } },
      {
        id: 2, stage: 'LAST_16', status: 'FINISHED', utcDate: 'y',
        homeTeam: { id: 1, name: 'England', tla: 'ENG' },
        awayTeam: { id: 2, name: 'Mexico', tla: 'MEX' },
        score: { winner: 'HOME_TEAM', duration: 'EXTRA_TIME', fullTime: { home: 2, away: 1 } },
      },
      {
        id: 3, stage: 'FINAL', status: 'IN_PLAY', utcDate: 'z',
        homeTeam: { id: 3, name: 'France', tla: 'FRA' },
        awayTeam: null,
        score: { winner: null, fullTime: { home: 0, away: null } },
      },
    ];
    const out = normalizeKnockout(raw as never);
    expect(out).toHaveLength(2); // group stage filtered out
    const r16 = out.find((m) => m.id === 2)!;
    expect(r16.status).toBe('finished');
    expect(r16.home!.code).toBe('GB_ENG'); // resolved from the draw, not the tla
    expect(r16.winnerCode).toBe('GB_ENG');
    expect(r16.score).toMatchObject({ a: 2, b: 1, duration: 'EXTRA_TIME' });
    const fin = out.find((m) => m.id === 3)!;
    expect(fin.status).toBe('live');
    expect(fin.winnerCode).toBeNull();
  });
});
