import type { Confidence } from '../types.js';
import { GAMES_PER_TEAM } from '../draw.js';

export interface MinimalRow {
  points: number;
  played: number;
  rank: number; // 1-based, qualifying = 1 or 2
}

const remaining = (r: MinimalRow) => Math.max(0, GAMES_PER_TEAM - r.played);
const floor = (r: MinimalRow) => r.points; // loses all remaining
const ceil = (r: MinimalRow) => r.points + 3 * remaining(r); // wins all remaining

/**
 * Classify each row's confidence by EXACT position lock.
 *
 *  confirmed = mathematically locked at its current rank — every other team is
 *              either clearly above (their floor > this team's ceiling) or
 *              clearly below (their ceiling < this team's floor). Ties on
 *              reachable points count as "not separated", so we never over-claim.
 *  likely    = not locked, but currently in a qualifying slot (rank 1 or 2).
 *  open      = not locked and outside the qualifying slots (rank 3 or 4).
 *
 * Special case: once every team in the group has played all its games, the
 * provider's ordering is final, so all four are `confirmed`.
 *
 * @param rows group rows (any order); classification is returned in the SAME order.
 */
export function classifyGroup(rows: MinimalRow[]): Confidence[] {
  const groupComplete = rows.every((r) => r.played >= GAMES_PER_TEAM);

  return rows.map((team) => {
    if (groupComplete) return 'confirmed';

    const tFloor = floor(team);
    const tCeil = ceil(team);

    const locked = rows.every((other) => {
      if (other === team) return true;
      const clearlyAbove = floor(other) > tCeil;
      const clearlyBelow = ceil(other) < tFloor;
      return clearlyAbove || clearlyBelow;
    });

    if (locked) return 'confirmed';
    return team.rank <= 2 ? 'likely' : 'open';
  });
}
