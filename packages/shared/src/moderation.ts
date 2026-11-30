/**
 * Basic word filter for user content (CLAUDE.md section 9). Matching ignores
 * case and accents and works on whole words, so "Asís" never matches "así".
 * The list is intentionally short; reports and pastors handle the rest.
 */
const BLOCKED_WORDS = [
  // Spanish
  'pendejo',
  'pendeja',
  'cabron',
  'cabrona',
  'chingar',
  'chingada',
  'chingado',
  'puta',
  'puto',
  'mierda',
  'verga',
  'culero',
  'pinche',
  'hijueputa',
  'malparido',
  'gilipollas',
  'coño',
  // English
  'fuck',
  'fucking',
  'shit',
  'bitch',
  'bastard',
  'asshole',
  'cunt',
  'dick',
  'motherfucker',
] as const;

const normalize = (text: string): string =>
  text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

const BLOCKED = new Set(BLOCKED_WORDS.map(normalize));

export function containsBlockedWords(text: string): boolean {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .some((word) => BLOCKED.has(word));
}
