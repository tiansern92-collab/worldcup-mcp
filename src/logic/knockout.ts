import type { RoundOf32Match } from './bracket.js';
import type {
  NormalizedKnockoutMatch,
  KnockoutStage,
  KnockoutRounds,
  KnockoutMatchOut,
  KnockoutSlot,
  KnockoutScore,
  MatchStatus,
} from '../types.js';

/**
 * Official 2026 knockout wiring, expressed over the R32 ties M1..M16 (the order
 * resolveRoundOf32 returns). Consecutive pairs feed each Round-of-16; fours feed
 * each quarter-final; M1..M8 -> SF1, M9..M16 -> SF2; winners -> final.
 * Official match numbers in M-order:
 */
const R16_NUMS = [89, 90, 93, 94, 91, 92, 95, 96];
const QF_NUMS = [97, 98, 99, 100];
const SF_NUMS = [101, 102];
const FINAL_NUM = 104;
const THIRD_NUM = 103;

interface Team {
  name: string;
  code: string;
}

/** A round node carries the (expected) participants so winners can propagate. */
interface BuiltRound {
  nodes: KnockoutMatchOut[];
  /** participants per node (for loser computation) */
  participants: Array<{ a: Team | null; b: Team | null }>;
  /** effective winner per node (only when the real match is finished) */
  winners: Array<Team | null>;
}

function teamOfSlot(slot: RoundOf32Match['slotA']): Team | null {
  return slot.decided ? { name: slot.team.name, code: slot.team.code } : null;
}

function slotFor(team: Team | null, feeder: string): KnockoutSlot {
  return team
    ? { posCode: feeder, decided: true, team: { name: team.name, code: team.code, confidence: 'confirmed' } }
    : { posCode: feeder, decided: false, feeder };
}

/** find a real knockout match for a given stage whose two teams match (unordered). */
function findMatch(
  ko: NormalizedKnockoutMatch[],
  stage: KnockoutStage,
  a: string,
  b: string,
): NormalizedKnockoutMatch | null {
  return (
    ko.find(
      (m) =>
        m.stage === stage &&
        m.home != null &&
        m.away != null &&
        ((m.home.code === a && m.away.code === b) ||
          (m.home.code === b && m.away.code === a)),
    ) ?? null
  );
}

/**
 * Build one round: each node j is between the winners of the two previous-round
 * nodes (prev[2j], prev[2j+1]); the real result (if any) is looked up by teams.
 */
function buildRound(
  prev: Array<Team | null>,
  stage: KnockoutStage,
  nums: number[],
  ko: NormalizedKnockoutMatch[],
  feeder: (nodeIdx: number, side: 0 | 1) => string,
): BuiltRound {
  const nodes: KnockoutMatchOut[] = [];
  const participants: BuiltRound['participants'] = [];
  const winners: Array<Team | null> = [];

  for (let j = 0; j < prev.length / 2; j++) {
    const a = prev[2 * j] ?? null;
    const b = prev[2 * j + 1] ?? null;
    let status: MatchStatus = 'scheduled';
    let score: KnockoutScore | null = null;
    let winnerCode: string | null = null;
    let winner: Team | null = null;

    if (a && b) {
      const fd = findMatch(ko, stage, a.code, b.code);
      if (fd) {
        status = fd.status;
        score = fd.score;
        if (fd.status === 'finished' && fd.winnerCode) {
          winnerCode = fd.winnerCode;
          winner = winnerCode === a.code ? a : winnerCode === b.code ? b : null;
        }
      }
    }

    const fA = feeder(j, 0);
    const fB = feeder(j, 1);
    nodes.push({
      match: nums[j]!,
      posA: fA,
      posB: fB,
      slotA: slotFor(a, fA),
      slotB: slotFor(b, fB),
      status,
      score,
      winnerCode,
    });
    participants.push({ a, b });
    winners.push(winner);
  }

  return { nodes, participants, winners };
}

/**
 * Build the full knockout tree. Structure is ours (official wiring); results are
 * overlaid from `ko` by matching teams. R32 winners are read from finished
 * LAST_32 matches; everything propagates from there. Unknown participants/results
 * become `decided:false` placeholders + `status:'scheduled'`.
 */
export function buildKnockout(
  r32: RoundOf32Match[],
  ko: NormalizedKnockoutMatch[],
): KnockoutRounds {
  // R32 winners from finished LAST_32 matches.
  const r32win: Array<Team | null> = r32.map((m) => {
    const a = teamOfSlot(m.slotA);
    const b = teamOfSlot(m.slotB);
    if (!a || !b) return null;
    const fd = findMatch(ko, 'LAST_32', a.code, b.code);
    if (fd && fd.status === 'finished' && fd.winnerCode) {
      return fd.winnerCode === a.code ? a : fd.winnerCode === b.code ? b : null;
    }
    return null;
  });

  const r16 = buildRound(r32win, 'LAST_16', R16_NUMS, ko, (j, s) => `R32 M${2 * j + s + 1}`);
  const qf = buildRound(r16.winners, 'QUARTER_FINALS', QF_NUMS, ko, (k, s) => `R16 #${R16_NUMS[2 * k + s]}`);
  const sf = buildRound(qf.winners, 'SEMI_FINALS', SF_NUMS, ko, (i, s) => `QF #${QF_NUMS[2 * i + s]}`);
  const final = buildRound(sf.winners, 'FINAL', [FINAL_NUM], ko, (_i, s) => `SF #${SF_NUMS[s]}`);

  // Third place: the two semi-final losers (known only once SFs are finished).
  const sfLosers: Array<Team | null> = sf.nodes.map((node, i) => {
    const { a, b } = sf.participants[i]!;
    if (!node.winnerCode || !a || !b) return null;
    return node.winnerCode === a.code ? b : a;
  });
  const third = buildRound(sfLosers, 'THIRD_PLACE', [THIRD_NUM], ko, (_i, s) => `SF #${SF_NUMS[s]} loser`);

  return {
    r16: r16.nodes,
    qf: qf.nodes,
    sf: sf.nodes,
    third: third.nodes,
    final: final.nodes,
  };
}
