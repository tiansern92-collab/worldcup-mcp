import type { StandingsProvider } from './types.js';
import type {
  ProviderSnapshot,
  RawRow,
  KnockoutSnapshot,
  NormalizedKnockoutMatch,
  KnockoutStage,
  MatchStatus,
} from '../types.js';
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

interface FDScore {
  winner: 'HOME_TEAM' | 'AWAY_TEAM' | 'DRAW' | null;
  duration?: string;
  fullTime?: { home: number | null; away: number | null };
  penalties?: { home: number | null; away: number | null };
}
interface FDMatch {
  id: number;
  stage: string;
  status: string;
  utcDate: string;
  homeTeam: FDTeam | null;
  awayTeam: FDTeam | null;
  score: FDScore;
}
interface FDMatchesResponse {
  matches: FDMatch[];
}

const KNOCKOUT_STAGES = new Set<KnockoutStage>([
  'LAST_32',
  'LAST_16',
  'QUARTER_FINALS',
  'SEMI_FINALS',
  'THIRD_PLACE',
  'FINAL',
]);

function mapStatus(s: string): MatchStatus {
  if (s === 'IN_PLAY' || s === 'PAUSED') return 'live';
  if (s === 'FINISHED' || s === 'AWARDED') return 'finished';
  return 'scheduled';
}

function mapTeam(t: FDTeam | null): { name: string; code: string } | null {
  if (!t || !t.name) return null;
  const draw = resolveDrawTeam(t.name);
  return { name: draw?.name ?? t.name, code: draw?.code ?? t.tla ?? '??' };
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

  /** Knockout fixtures/results from the SAME competition + token (one extra GET). */
  async fetchKnockout(): Promise<KnockoutSnapshot> {
    if (!this.token) {
      throw new Error(
        'FOOTBALL_DATA_TOKEN is empty. Get a free token at https://www.football-data.org/client/register',
      );
    }
    const res = await fetch(`${BASE}/competitions/${COMPETITION}/matches`, {
      headers: { 'X-Auth-Token': this.token },
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(
        `football-data.org ${res.status} ${res.statusText}: ${body.slice(0, 200)}`,
      );
    }
    const data = (await res.json()) as FDMatchesResponse;
    return {
      matches: normalizeKnockout(data.matches ?? []),
      fetchedAt: new Date().toISOString(),
    };
  }
}

/** Filter to knockout stages and normalize (exported for unit tests). */
export function normalizeKnockout(matches: FDMatch[]): NormalizedKnockoutMatch[] {
  return matches
    .filter((m) => KNOCKOUT_STAGES.has(m.stage as KnockoutStage))
    .map((m) => {
      const home = mapTeam(m.homeTeam);
      const away = mapTeam(m.awayTeam);
      const status = mapStatus(m.status);
      const ft = m.score?.fullTime;
      const pens = m.score?.penalties;
      const score = {
        a: ft?.home ?? null,
        b: ft?.away ?? null,
        ...(m.score?.duration ? { duration: m.score.duration } : {}),
        ...(pens && pens.home != null && pens.away != null
          ? { penalties: { a: pens.home, b: pens.away } }
          : {}),
      };
      let winnerCode: string | null = null;
      if (status === 'finished') {
        if (m.score?.winner === 'HOME_TEAM') winnerCode = home?.code ?? null;
        else if (m.score?.winner === 'AWAY_TEAM') winnerCode = away?.code ?? null;
      }
      return {
        id: m.id,
        stage: m.stage as KnockoutStage,
        status,
        utcDate: m.utcDate,
        home,
        away,
        score,
        winnerCode,
      };
    });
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
