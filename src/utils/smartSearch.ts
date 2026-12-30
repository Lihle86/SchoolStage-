export interface SearchableMember {
  uid: string;
  fullName: string;
  firstName?: string;
  lastName?: string;
  schoolName?: string;
  graduationYear?: string;
  avatarUrl?: string;
  searchPrefixes?: string[];
}

export function buildSearchPrefixes(fullName: string, schoolName = ""): string[] {
  const cleanWords = fullName
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  const tokens = new Set<string>();

  const addPrefixes = (word: string) => {
    if (word.length < 3) return;
    for (let i = 3; i <= word.length; i++) {
      tokens.add(word.slice(0, i));
    }
  };

  cleanWords.forEach(addPrefixes);

  if (cleanWords.length > 1) {
    addPrefixes(cleanWords.join(""));
    addPrefixes([...cleanWords].reverse().join(""));
  }

  if (schoolName) {
    schoolName
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, "")
      .trim()
      .split(/\s+/)
      .forEach(addPrefixes);
  }

  return Array.from(tokens);
}

export function filterMembersInstant(
  members: SearchableMember[],
  rawQuery: string,
  blockedIds: string[] = []
): SearchableMember[] {
  const normalizedQuery = rawQuery
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .trim();

  if (normalizedQuery.length < 3) return [];

  return members.filter((member) => {
    if (blockedIds.includes(member.uid)) return false;

    if (member.searchPrefixes?.some((prefix) => prefix.startsWith(normalizedQuery))) {
      return true;
    }

    const generated = buildSearchPrefixes(member.fullName, member.schoolName);
    return generated.some((prefix) => prefix.startsWith(normalizedQuery));
  });
}
