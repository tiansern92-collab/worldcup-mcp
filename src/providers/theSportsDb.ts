import type { StandingsProvider } from './types.js';
import type { ProviderSnapshot, RawRow } from '../types.js';
import {
  GROUP_LETTERS,
  GAMES_PER_TEAM,
  resolveDrawTeam,
  type GroupLetter,
} from '../draw.js';

const WC_LEAGUE_ID = '4429';
const SEASON = '2026';

interface TSDBRow {
  intRank: string;
  strTeam: string;
  strGroup: string; // "Group A"
  intPlayed: string;
  intWin: string;
  intDraw: string;
  intLoss: string;
  intGoalsFor: string;
  intGoalsAgainst: string;
  intGoalDifference: string;
  intPoints: string;
}

function num(v: string | undefined): number {
  const n = Number.parseInt(v ?? '', 10);
  return Number.isFinite(n) ? n : 0;
}

function groupNameToLetter(g: string | undefined): GroupLetter | undefined {
  const m = /group\s+([A-L])/i.exec(g ?? '');
  return m ? (m[1]!.toUpperCase() as GroupLetter) : undefined;
}

/**
 * Secondary provider. WORKS but the free public key ("3"/"123") hard-caps every
 * response at ~5 rows, so it cannot deliver all 12 groups. A Premium key removes
 * the cap. The provider flags incompleteness loudly instead of pretending.
 */
export class TheSportsDbProvider implements StandingsProvider {
  readonly name = 'thesportsdb.com';
  private readonly key: string;

  constructor(key: string) {
    this.key = key || '3';
  }

  async fetch(): Promise<ProviderSnapshot> {
    const url = `https://www.thesportsdb.com/api/v1/json/${this.key}/lookuptable.php?l=${WC_LEAGUE_ID}&s=${SEASON}`;
    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(`thesportsdb ${res.status} ${res.statusText}`);
    }
    const data = (await res.json()) as { table: TSDBRow[] | null };
    return normalizeTsdb(data.table ?? []);
  }
}

export function normalizeTsdb(table: TSDBRow[]): ProviderSnapshot {
  const groups = {} as Record<GroupLetter, RawRow[]>;
  for (const l of GROUP_LETTERS) groups[l] = [];

  for (const r of table) {
    const letter = groupNameToLetter(r.strGroup);
    if (!letter) continue;
    const draw = resolveDrawTeam(r.strTeam);
    groups[letter].push({
      name: draw?.name ?? r.strTeam,
      code: draw?.code ?? '??',
      played: num(r.intPlayed),
      won: num(r.intWin),
      drawn: num(r.intDraw),
      lost: num(r.intLoss),
      goalsFor: num(r.intGoalsFor),
      goalsAgainst: num(r.intGoalsAgainst),
      goalDifference: num(r.intGoalDifference),
      points: num(r.intPoints),
      rank: num(r.intRank),
    });
  }
  for (const l of GROUP_LETTERS) groups[l].sort((a, b) => a.rank - b.rank);

  const allRows = GROUP_LETTERS.flatMap((l) => groups[l]);
  if (allRows.length < GROUP_LETTERS.length * 4) {
    // Loud, non-throwing signal: free tier truncated the data.
    console.error(
      `[thesportsdb] WARNING: only ${allRows.length}/48 standings rows returned — ` +
        `the free tier caps responses. Group coverage is INCOMPLETE. Use a Premium key.`,
    );
  }

  const groupStageComplete =
    allRows.length === GROUP_LETTERS.length * 4 &&
    allRows.every((r) => r.played >= GAMES_PER_TEAM);

  return {
    groups,
    groupStageComplete,
    fetchedAt: new Date().toISOString(),
  };
}
