import type { StandingsProvider } from './types.js';
import type { ProviderSnapshot, RawRow } from '../types.js';
import {
  GROUP_LETTERS,
  GAMES_PER_TEAM,
  resolveDrawTeam,
  type GroupLetter,
} from '../draw.js';

const BASE = 'https://api.football-data.org/v4';
const COMPETITION = 'WC';

interface FDTeam {
  id: number;
  name: string;
  shortName?: string;
  tla?: string;
}
interface FDRow {
  position: number;
  team: FDTeam;
  playedGames: number;
  won: number;
  draw: number;
  lost: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
}
interface FDStanding {
  stage: string;
  type: string;
  group: string | null;
  table: FDRow[];
}
interface FDResponse {
  standings: FDStanding[];
}

/** "GROUP_A" / "Group A" -> "A". Returns undefined if not a recognized group key. */
function groupKeyToLetter(key: string | null): GroupLetter | undefined {
  if (!key) return undefined;
  const m = /^GROUP[\s_]?([A-L])$/.exec(key.toUpperCase());
  return m ? (m[1] as GroupLetter) : undefined;
}

export class FootballDataProvider implements StandingsProvider {
  readonly name = 'football-data.org';
  private readonly token: string;

  constructor(token: string) {
    // Empty token is tolerated so the server still starts and serves an
    // all-undecided bracket (stale); fetch() reports the missing-token error,
    // which the cache layer turns into a stale fallback.
    this.token = token;
  }

  async fetch(): Promise<ProviderSnapshot> {
    if (!this.token) {
      throw new Error(
        'FOOTBALL_DATA_TOKEN is empty. Get a free token at https://www.football-data.org/client/register',
      );
    }
    const res = await fetch(`${BASE}/competitions/${COMPETITION}/standings`, {
      headers: { 'X-Auth-Token': this.token },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(
        `football-data.org ${res.status} ${res.statusText}: ${body.slice(0, 200)}`,
      );
    }
    const data = (await res.json()) as FDResponse;
    return normalize(data);
  }
}

export function normalize(data: FDResponse): ProviderSnapshot {
  const groups = {} as Record<GroupLetter, RawRow[]>;
  for (const l of GROUP_LETTERS) groups[l] = [];

  const totals = (data.standings ?? []).filter(
    (s) => s.type === 'TOTAL' && groupKeyToLetter(s.group),
  );

  for (const s of totals) {
    const letter = groupKeyToLetter(s.group)!;
    const rows = s.table
      .slice()
      .sort((a, b) => a.position - b.position)
      .map<RawRow>((r) => {
        const draw = resolveDrawTeam(r.team.name);
        const code = draw?.code ?? r.team.tla ?? '??';
        return {
          name: draw?.name ?? r.team.name,
          code,
          played: r.playedGames,
          won: r.won,
          drawn: r.draw,
          lost: r.lost,
          goalsFor: r.goalsFor,
          goalsAgainst: r.goalsAgainst,
          goalDifference: r.goalDifference,
          points: r.points,
          rank: r.position,
        };
      });
    groups[letter] = rows;
  }

  // Complete once every group has 4 rows and all of them played 3 games.
  const allRows = GROUP_LETTERS.flatMap((l) => groups[l]);
  const groupStageComplete =
    allRows.length === GROUP_LETTERS.length * 4 &&
    allRows.every((r) => r.played >= GAMES_PER_TEAM);

  return {
    groups,
    groupStageComplete,
    fetchedAt: new Date().toISOString(),
  };
}
