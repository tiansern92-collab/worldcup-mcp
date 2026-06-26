/**
 * Live smoke test: hits the real provider ONCE, prints all 12 group tables and
 * the 16 R32 slots, and asserts structural truths. Exit non-zero on any failure.
 *   npm run verify
 */
import { loadDotEnv } from './env.js';
import { providerFromEnv, enrich } from './service.js';
import { resolveRoundOf32 } from './logic/bracket.js';
import { GROUP_LETTERS, DRAW, resolveDrawTeam, type GroupLetter } from './draw.js';
import type { GroupStandings } from './types.js';

const fail: string[] = [];
const check = (cond: boolean, msg: string) => {
  if (!cond) fail.push(msg);
};

function printGroups(standings: GroupStandings): void {
  for (const g of GROUP_LETTERS) {
    console.log(`\nGroup ${g}`);
    console.log('  #  Team                 Pl  W  D  L  GF  GA  GD  Pts  Conf');
    for (const t of standings[g]) {
      console.log(
        `  ${String(t.rank).padEnd(2)} ${t.name.padEnd(20)} ` +
          `${String(t.played).padStart(2)} ${String(t.won).padStart(2)} ` +
          `${String(t.drawn).padStart(2)} ${String(t.lost).padStart(2)} ` +
          `${String(t.goalsFor).padStart(3)} ${String(t.goalsAgainst).padStart(3)} ` +
          `${String(t.goalDifference).padStart(3)} ${String(t.points).padStart(3)}  ` +
          `${t.confidence} (${t.code})`,
      );
    }
  }
}

async function main(): Promise<void> {
  loadDotEnv();
  const provider = providerFromEnv();
  console.log(`Provider: ${provider.name}`);

  let snapshot;
  try {
    snapshot = await provider.fetch();
  } catch (err) {
    console.error(
      `\nFETCH FAILED: ${err instanceof Error ? err.message : String(err)}`,
    );
    console.error(
      'If using football-data.org, set FOOTBALL_DATA_TOKEN (free signup at ' +
        'https://www.football-data.org/client/register).',
    );
    process.exitCode = 1;
    return;
  }

  const standings = enrich(snapshot);
  printGroups(standings);

  // ---- assertions ----------------------------------------------------------
  const present = GROUP_LETTERS.filter((g) => standings[g].length > 0);
  check(present.length === 12, `expected 12 groups, found ${present.length}`);

  for (const g of GROUP_LETTERS) {
    check(
      standings[g].length === 4,
      `group ${g} has ${standings[g].length} teams (expected 4)`,
    );
  }

  // no team in two groups + codes map to the official draw
  const seen = new Map<string, GroupLetter>();
  for (const g of GROUP_LETTERS) {
    for (const t of standings[g]) {
      if (seen.has(t.name)) {
        fail.push(`team "${t.name}" appears in groups ${seen.get(t.name)} and ${g}`);
      }
      seen.set(t.name, g);
      const draw = resolveDrawTeam(t.name);
      check(!!draw, `team "${t.name}" (group ${g}) not found in official draw`);
      if (draw) {
        check(
          draw.group === g,
          `team "${t.name}" is in provider group ${g} but draw says ${draw.group}`,
        );
        check(
          draw.code === t.code,
          `team "${t.name}" code ${t.code} != draw code ${draw.code}`,
        );
      }
    }
  }
  check(seen.size === DRAW.length, `expected ${DRAW.length} unique teams, got ${seen.size}`);

  // ---- R32 ----------------------------------------------------------------
  const matches = resolveRoundOf32(standings, snapshot.groupStageComplete);
  check(matches.length === 16, `expected 16 R32 matches, got ${matches.length}`);
  console.log('\nRound of 32 (group stage complete: ' + snapshot.groupStageComplete + ')');
  for (const m of matches) {
    const fmt = (s: typeof m.slotA) =>
      s.decided ? `${s.posCode}=${s.team.name}(${s.team.confidence})` : `${s.posCode}=[${(s as any).eligibleGroups.join('/')}]`;
    console.log(`  M${String(m.match).padStart(2)}  ${fmt(m.slotA).padEnd(34)} vs  ${fmt(m.slotB)}`);
  }

  if (fail.length) {
    console.error(`\n❌ VERIFY FAILED (${fail.length}):`);
    for (const f of fail) console.error('   - ' + f);
    process.exitCode = 1;
    return;
  }
  console.log('\n✅ VERIFY PASSED: 12 groups, 4 teams each, unique teams, codes map to draw, 16 R32 matches.');
}

main().catch((err) => {
  console.error('verify error:', err);
  process.exitCode = 1;
});
