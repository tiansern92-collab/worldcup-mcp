/**
 * Official 2026 FIFA World Cup group draw (nation -> group).
 *
 * This table is NOT standings data — it is the fixed draw used to (a) validate
 * that a live provider's payload covers the right teams and (b) map nation names
 * to the ISO-2 / GB_ENG / GB_SCT country codes the tool contract requires.
 * Standings (played/points/GD/...) ALWAYS come from the live provider.
 */

export type GroupLetter =
  | 'A' | 'B' | 'C' | 'D' | 'E' | 'F'
  | 'G' | 'H' | 'I' | 'J' | 'K' | 'L';

export const GROUP_LETTERS: GroupLetter[] = [
  'A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L',
];

export interface DrawTeam {
  name: string;
  /** ISO-3166-1 alpha-2, or GB_ENG / GB_SCT for home nations. */
  code: string;
  group: GroupLetter;
}

/** canonical name -> code, with the group it belongs to. */
export const DRAW: DrawTeam[] = [
  // A
  { name: 'Mexico', code: 'MX', group: 'A' },
  { name: 'South Africa', code: 'ZA', group: 'A' },
  { name: 'South Korea', code: 'KR', group: 'A' },
  { name: 'Czechia', code: 'CZ', group: 'A' },
  // B
  { name: 'Switzerland', code: 'CH', group: 'B' },
  { name: 'Canada', code: 'CA', group: 'B' },
  { name: 'Bosnia & Herzegovina', code: 'BA', group: 'B' },
  { name: 'Qatar', code: 'QA', group: 'B' },
  // C
  { name: 'Brazil', code: 'BR', group: 'C' },
  { name: 'Morocco', code: 'MA', group: 'C' },
  { name: 'Scotland', code: 'GB_SCT', group: 'C' },
  { name: 'Haiti', code: 'HT', group: 'C' },
  // D
  { name: 'USA', code: 'US', group: 'D' },
  { name: 'Australia', code: 'AU', group: 'D' },
  { name: 'Paraguay', code: 'PY', group: 'D' },
  { name: 'Türkiye', code: 'TR', group: 'D' },
  // E
  { name: 'Germany', code: 'DE', group: 'E' },
  { name: 'Ivory Coast', code: 'CI', group: 'E' },
  { name: 'Ecuador', code: 'EC', group: 'E' },
  { name: 'Curaçao', code: 'CW', group: 'E' },
  // F
  { name: 'Netherlands', code: 'NL', group: 'F' },
  { name: 'Japan', code: 'JP', group: 'F' },
  { name: 'Sweden', code: 'SE', group: 'F' },
  { name: 'Tunisia', code: 'TN', group: 'F' },
  // G
  { name: 'Egypt', code: 'EG', group: 'G' },
  { name: 'Iran', code: 'IR', group: 'G' },
  { name: 'Belgium', code: 'BE', group: 'G' },
  { name: 'New Zealand', code: 'NZ', group: 'G' },
  // H
  { name: 'Spain', code: 'ES', group: 'H' },
  { name: 'Uruguay', code: 'UY', group: 'H' },
  { name: 'Cape Verde', code: 'CV', group: 'H' },
  { name: 'Saudi Arabia', code: 'SA', group: 'H' },
  // I
  { name: 'France', code: 'FR', group: 'I' },
  { name: 'Norway', code: 'NO', group: 'I' },
  { name: 'Senegal', code: 'SN', group: 'I' },
  { name: 'Iraq', code: 'IQ', group: 'I' },
  // J
  { name: 'Argentina', code: 'AR', group: 'J' },
  { name: 'Austria', code: 'AT', group: 'J' },
  { name: 'Algeria', code: 'DZ', group: 'J' },
  { name: 'Jordan', code: 'JO', group: 'J' },
  // K
  { name: 'Colombia', code: 'CO', group: 'K' },
  { name: 'Portugal', code: 'PT', group: 'K' },
  { name: 'DR Congo', code: 'CD', group: 'K' },
  { name: 'Uzbekistan', code: 'UZ', group: 'K' },
  // L
  { name: 'England', code: 'GB_ENG', group: 'L' },
  { name: 'Ghana', code: 'GH', group: 'L' },
  { name: 'Croatia', code: 'HR', group: 'L' },
  { name: 'Panama', code: 'PA', group: 'L' },
];

/** Normalize a provider-supplied name to compare against the draw. */
export function normalizeName(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // strip diacritics
    .replace(/&/g, 'and')
    .replace(/[^a-z0-9]/g, '');
}

/**
 * Aliases providers commonly use -> canonical draw name.
 * Keys are normalized via normalizeName().
 */
const ALIASES: Record<string, string> = {
  korearepublic: 'South Korea',
  republicofkorea: 'South Korea',
  southkorea: 'South Korea',
  czechrepublic: 'Czechia',
  czechia: 'Czechia',
  cotedivoire: 'Ivory Coast',
  ivorycoast: 'Ivory Coast',
  iriran: 'Iran',
  iran: 'Iran',
  turkiye: 'Türkiye',
  turkey: 'Türkiye',
  unitedstates: 'USA',
  usa: 'USA',
  unitedstatesofamerica: 'USA',
  bosniaandherzegovina: 'Bosnia & Herzegovina',
  bosniaherzegovina: 'Bosnia & Herzegovina',
  capeverde: 'Cape Verde',
  capeverdeislands: 'Cape Verde',
  caboverde: 'Cape Verde',
  drcongo: 'DR Congo',
  democraticrepublicofthecongo: 'DR Congo',
  congodr: 'DR Congo',
  curacao: 'Curaçao',
  newzealand: 'New Zealand',
  saudiarabia: 'Saudi Arabia',
  southafrica: 'South Africa',
};

const BY_NORM_NAME = new Map<string, DrawTeam>();
for (const t of DRAW) {
  BY_NORM_NAME.set(normalizeName(t.name), t);
}

/** Resolve a provider name (or alias) to the draw entry, or undefined. */
export function resolveDrawTeam(rawName: string): DrawTeam | undefined {
  const norm = normalizeName(rawName);
  const direct = BY_NORM_NAME.get(norm);
  if (direct) return direct;
  const aliased = ALIASES[norm];
  if (aliased) return BY_NORM_NAME.get(normalizeName(aliased));
  return undefined;
}

export const TEAMS_PER_GROUP = 4;
export const GAMES_PER_TEAM = 3; // round-robin of 4
