/**
 * Search Keywords Generator for SchoolStage "Facebook-style" People Search.
 * Generates case-insensitive, accent-free prefix keywords (lengths 1 to 20)
 * for first name, surname, username, full name, and individual sub-words.
 */

/**
 * Lowercases, trims, and strips all accents/diacritics from a string.
 */
export function normalizeSearchToken(str?: string | null): string {
  if (!str || typeof str !== 'string') return '';
  return str
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Splits a token into sub-words (handling spaces, hyphens, underscores, dots, and camelCase/digit transitions).
 * E.g. "VusiweDuda58" -> ["vusiweduda58", "vusiwe", "duda", "58"]
 */
function extractSubWords(raw: string): string[] {
  if (!raw) return [];
  const normalized = normalizeSearchToken(raw);
  if (!normalized) return [];

  const words = new Set<string>();

  // Full token cleaned
  const cleanedFull = normalized.replace(/[^a-z0-9_-]/g, '');
  if (cleanedFull) words.add(cleanedFull);

  // Split on whitespace and common punctuation
  const splitPunct = normalized.split(/[\s\-_.@,+/]+/);
  for (const part of splitPunct) {
    const clean = part.replace(/[^a-z0-9]/g, '');
    if (clean) words.add(clean);
  }

  // CamelCase or digit transition splitting on the original string
  const camelSplit = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([a-zA-Z])/g, '$1 $2');
  const camelTokens = normalizeSearchToken(camelSplit).split(/[\s\-_.@,+/]+/);
  for (const ct of camelTokens) {
    const clean = ct.replace(/[^a-z0-9]/g, '');
    if (clean) words.add(clean);
  }

  return Array.from(words);
}

/**
 * Builds search keyword prefixes (length 1 to 20) for a person.
 * Used for Firestore `where("searchKeywords", "array-contains", prefix)`.
 */
export function buildSearchKeywords(
  firstName?: string | null,
  surname?: string | null,
  username?: string | null
): string[] {
  const rawFirst = typeof firstName === 'string' ? firstName : '';
  const rawSurname = typeof surname === 'string' ? surname : '';
  const rawUsername = typeof username === 'string' ? username.trim().replace(/^@+/, '') : '';

  const normFirst = normalizeSearchToken(rawFirst);
  const normSurname = normalizeSearchToken(rawSurname);
  const normFullName = [normFirst, normSurname].filter(Boolean).join(' ').trim();
  const normReversedName = [normSurname, normFirst].filter(Boolean).join(' ').trim();

  const primaryWords = new Set<string>();
  const secondaryWords = new Set<string>();

  // Split raw tokens on whitespace/punctuation first so every word is guaranteed priority
  const addPrimaryWords = (raw: string) => {
    const norm = normalizeSearchToken(raw);
    if (!norm) return;
    for (const part of norm.split(/[\s\-_.@,+/]+/)) {
      const clean = part.replace(/[^a-z0-9]/g, '');
      if (clean) primaryWords.add(clean);
    }
  };

  addPrimaryWords(rawFirst);
  addPrimaryWords(rawSurname);
  addPrimaryWords(rawUsername);

  // Add camelCase/digit transition and full-token subwords (passing raw strings preserves camelCase)
  extractSubWords(rawFirst).forEach((w) => {
    if (!primaryWords.has(w)) secondaryWords.add(w);
  });
  extractSubWords(rawSurname).forEach((w) => {
    if (!primaryWords.has(w)) secondaryWords.add(w);
  });
  extractSubWords(rawUsername).forEach((w) => {
    if (!primaryWords.has(w)) secondaryWords.add(w);
  });

  const prefixes = new Set<string>();

  const addPrefixesForWord = (word: string) => {
    if (!word) return;
    const maxLen = Math.min(word.length, 20);
    for (let i = 1; i <= maxLen; i++) {
      prefixes.add(word.slice(0, i));
    }
  };

  // 1. Core word prefixes first (e.g. "l", "li", "lih", "lihl", "lihle")
  primaryWords.forEach((w) => addPrefixesForWord(w));

  // 2. Sub-word / camelCase / digit-split prefixes
  secondaryWords.forEach((w) => addPrefixesForWord(w));

  // 3. Prefixes of full combined name (e.g. "lihle duda" -> "lihle ", "lihle du", "lihle duda")
  if (normFullName && normFullName.includes(' ')) {
    const cleanFull = normFullName.replace(/[^a-z0-9_ -]/g, '');
    const maxFullLen = Math.min(cleanFull.length, 20);
    for (let i = 1; i <= maxFullLen; i++) {
      prefixes.add(cleanFull.slice(0, i));
    }
  }

  // 4. Prefixes of reversed full name (e.g. "duda lihle")
  if (normReversedName && normReversedName.includes(' ')) {
    const cleanRev = normReversedName.replace(/[^a-z0-9_ -]/g, '');
    const maxRevLen = Math.min(cleanRev.length, 20);
    for (let i = 1; i <= maxRevLen; i++) {
      prefixes.add(cleanRev.slice(0, i));
    }
  }

  // Cap at 350 items for Firestore array safety
  return Array.from(prefixes).slice(0, 350);
}
