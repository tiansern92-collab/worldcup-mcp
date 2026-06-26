import { CachedProvider } from './cache.js';
import type { StandingsProvider } from './providers/types.js';
import { FootballDataProvider } from './providers/footballData.js';
import { TheSportsDbProvider } from './providers/theSportsDb.js';
import { classifyGroup } from './logic/confidence.js';
import { resolveRoundOf32, type RoundOf32Match } from './logic/bracket.js';
import { GROUP_LETTERS, type GroupLetter } from './draw.js';
import type { GroupStandings, ProviderSnapshot, TeamStanding } from './types.js';

export interface StandingsResult {
  standings: GroupStandings;
  stale: boolean;
  fetchedAt: string;
  source: string;
}
export interface RoundOf32Result {
  matches: RoundOf32Match[];
  stale: boolean;
  fetchedAt: string;
}

const EMPTY_GROUPS = (): GroupStandings => {
  const g = {} as GroupStandings;
  for (const l of GROUP_LETTERS) g[l] = [];
  return g;
};

/** Build a provider from env. Swap source here without touching tool code. */
export function providerFromEnv(env: NodeJS.ProcessEnv = process.env): StandingsProvider {
  const which = (env.PROVIDER ?? 'football-data').toLowerCase();
  if (which === 'thesportsdb') {
    return new TheSportsDbProvider(env.THESPORTSDB_KEY ?? '3');
  }
  return new FootballDataProvider(env.FOOTBALL_DATA_TOKEN ?? '');
}

/** Enrich a raw snapshot into confidence-classified group standings. */
export function enrich(snapshot: ProviderSnapshot): GroupStandings {
  const out = EMPTY_GROUPS();
  for (const letter of GROUP_LETTERS) {
    const rows = snapshot.groups[letter] ?? [];
    const confidences = classifyGroup(
      rows.map((r) => ({ points: r.points, played: r.played, rank: r.rank })),
    );
    out[letter] = rows.map<TeamStanding>((r, i) => ({
      name: r.name,
      code: r.code,
      played: r.played,
      won: r.won,
      drawn: r.drawn,
      lost: r.lost,
      goalsFor: r.goalsFor,
      goalsAgainst: r.goalsAgainst,
      goalDifference: r.goalDifference,
      points: r.points,
      rank: r.rank,
      confidence: confidences[i]!,
    }));
  }
  return out;
}

export class WorldCupService {
  private readonly cache: CachedProvider;
  readonly sourceName: string;

  constructor(provider: StandingsProvider, ttlMs = 60_000) {
    this.cache = new CachedProvider(provider, ttlMs);
    this.sourceName = provider.name;
  }

  async getGroupStandings(): Promise<StandingsResult> {
    const { snapshot, stale, fetchedAt } = await this.cache.get();
    const standings = snapshot ? enrich(snapshot) : EMPTY_GROUPS();
    return { standings, stale, fetchedAt, source: this.sourceName };
  }

  async getRoundOf32(): Promise<RoundOf32Result> {
    const { snapshot, stale, fetchedAt } = await this.cache.get();
    const standings = snapshot ? enrich(snapshot) : EMPTY_GROUPS();
    const complete = snapshot?.groupStageComplete ?? false;
    return {
      matches: resolveRoundOf32(standings, complete),
      stale,
      fetchedAt,
    };
  }
}
