/**
 * Prints get_knockout_results for (1) the LIVE source and (2) a synthetic
 * partially-played state, so the output shape can be eyeballed before the real
 * knockouts begin. Run: npx tsx scripts/knockout-demo.ts
 */
import { loadDotEnv } from '../src/env.js';
import { providerFromEnv, WorldCupService } from '../src/service.js';
import type { StandingsProvider } from '../src/providers/types.js';
import type { NormalizedKnockoutMatch, KnockoutSnapshot } from '../src/types.js';

loadDotEnv();

function summarize(label: string, rounds: any): void {
  console.log(`\n===== ${label} =====`);
  for (const key of ['r16', 'qf', 'sf', 'third', 'final'] as const) {
    for (const m of rounds[key]) {
      const side = (s: any) => (s.decided ? `${s.team.name}` : `[${s.feeder}]`);
      const sc = m.score && m.score.a != null ? ` ${m.score.a}-${m.score.b}` : '';
      const w = m.winnerCode ? ` -> ${m.winnerCode}` : '';
      console.log(
        `  ${key.toUpperCase().padEnd(5)} #${String(m.match).padEnd(3)} ` +
          `${side(m.slotA).padEnd(22)} vs ${side(m.slotB).padEnd(22)} [${m.status}]${sc}${w}`,
      );
    }
  }
}

async function main(): Promise<void> {
  const real = providerFromEnv();
  const live = new WorldCupService(real);

  // 1) LIVE
  const liveRes = await live.getKnockoutResults();
  summarize(`LIVE (stale=${liveRes.stale}, fetchedAt=${liveRes.fetchedAt})`, liveRes.rounds);

  // 2) SYNTHETIC PARTIAL — reuse real R32 teams, mark M1..M4 + R16 #89 as played.
  const r32 = (await live.getRoundOf32()).matches;
  const code = (s: any) => (s.decided ? s.team.code : null);
  const name = (s: any) => (s.decided ? s.team.name : null);
  const m = (i: number) => r32[i - 1]!; // 1-based M number

  let id = 5000;
  const fin = (
    stage: NormalizedKnockoutMatch['stage'],
    a: { code: string; name: string },
    b: { code: string; name: string },
    winner: { code: string; name: string },
  ): NormalizedKnockoutMatch => ({
    id: id++,
    stage,
    status: 'finished',
    utcDate: '2026-06-28T19:00:00Z',
    home: a,
    away: b,
    score: { a: 2, b: 1, duration: 'REGULAR' },
    winnerCode: winner.code,
  });
  const t = (s: any) => ({ code: code(s), name: name(s) });

  // Winners: slotA of M1..M4 advance; then R16 #89 = (M1 vs M2 winners), M1 wins.
  const w1 = t(m(1).slotA), w2 = t(m(2).slotA), w3 = t(m(3).slotA), w4 = t(m(4).slotA);
  const partialKo: NormalizedKnockoutMatch[] = [
    fin('LAST_32', t(m(1).slotA), t(m(1).slotB), w1),
    fin('LAST_32', t(m(2).slotA), t(m(2).slotB), w2),
    fin('LAST_32', t(m(3).slotA), t(m(3).slotB), w3),
    fin('LAST_32', t(m(4).slotA), t(m(4).slotB), w4),
    fin('LAST_16', w1, w2, w1), // R16 #89 played; M1 winner advances
  ];

  const mockProvider: StandingsProvider = {
    name: 'mock-partial',
    fetch: () => real.fetch(),
    fetchKnockout: async (): Promise<KnockoutSnapshot> => ({
      matches: partialKo,
      fetchedAt: new Date().toISOString(),
    }),
  };
  const partial = new WorldCupService(mockProvider);
  const partRes = await partial.getKnockoutResults();
  summarize('SYNTHETIC PARTIAL (R32 M1-M4 done, R16 #89 done)', partRes.rounds);

  console.log('\n--- raw JSON: SYNTHETIC PARTIAL ---');
  console.log(JSON.stringify(partRes, null, 1));
}

main().catch((e) => {
  console.error('demo error:', e);
  process.exitCode = 1;
});
