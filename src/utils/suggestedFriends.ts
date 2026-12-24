import type {
  DiscoveryUser,
  EducationEntry,
  MatchedSchoolStageContact,
  PrivateChatThread,
  School,
  SchoolAttendedEntry,
  SuggestedFriendReason,
  UserProfile,
} from '../types';
import type { CachedDeviceContact } from './deviceSession';
import { normalizePhonePlus27 } from './phone';

interface NormalizedSchoolItem {
  normalized: string;
  displayName: string;
  year: string;
  yearRange: string;
  startNum: number | null;
  endNum: number | null;
}

const SA_LOCATION_HINTS: Array<{ keywords: string[]; community: string; province: string }> = [
  {
    keywords: ['khayelitsha', 'luhlaza', 'kwamfundo', 'chris hani', 'false bay'],
    community: 'Khayelitsha',
    province: 'Western Cape',
  },
  {
    keywords: ['gugulethu', 'fezeka', 'i d mkize'],
    community: 'Gugulethu',
    province: 'Western Cape',
  },
  {
    keywords: ['mitchells plain', 'mondale', 'spine road'],
    community: 'Mitchells Plain',
    province: 'Western Cape',
  },
  {
    keywords: ['langa', 'kulani', 'isilimela'],
    community: 'Langa',
    province: 'Western Cape',
  },
  {
    keywords: [
      'cape town',
      'uct',
      'university of cape town',
      'cput',
      'cape peninsula',
      'uwc',
      'western cape',
      'bellville',
      'stellenbosch',
      'northlink',
      'wynberg',
      'rondebosch',
    ],
    community: 'Cape Town',
    province: 'Western Cape',
  },
  {
    keywords: ['soweto', 'orlando', 'morris isaacson', 'pace', 'meadowlands', 'diepkloof'],
    community: 'Soweto',
    province: 'Gauteng',
  },
  {
    keywords: [
      'alexandra',
      'sandton',
      'johannesburg',
      'wits',
      'witwatersrand',
      'university of johannesburg',
      'uj ',
    ],
    community: 'Johannesburg',
    province: 'Gauteng',
  },
  {
    keywords: [
      'pretoria',
      'tshwane',
      'university of pretoria',
      'tut',
      'mamelodi',
      'soshanguve',
      'atteridgeville',
      'gauteng',
    ],
    community: 'Pretoria',
    province: 'Gauteng',
  },
  {
    keywords: ['umlazi', 'durban', 'ukzn', 'kwazulu', 'dut', 'kwa-zulu', 'pietermaritzburg', 'pinetown'],
    community: 'Durban',
    province: 'KwaZulu-Natal',
  },
  {
    keywords: [
      'gqeberha',
      'port elizabeth',
      'nelson mandela',
      'east london',
      'mthatha',
      'eastern cape',
      'fort hare',
      'rhodes',
      'walter sisulu',
    ],
    community: 'Gqeberha',
    province: 'Eastern Cape',
  },
  {
    keywords: ['polokwane', 'turfloop', 'university of limpopo', 'venda', 'limpopo'],
    community: 'Polokwane',
    province: 'Limpopo',
  },
  {
    keywords: ['bloemfontein', 'university of the free state', 'cut ', 'free state'],
    community: 'Bloemfontein',
    province: 'Free State',
  },
  {
    keywords: ['mbombela', 'nelspruit', 'mpumalanga', 'witbank', 'emalahleni'],
    community: 'Mbombela',
    province: 'Mpumalanga',
  },
  {
    keywords: ['mahikeng', 'potchefstroom', 'north-west', 'north west', 'rustenburg'],
    community: 'North West',
    province: 'North West',
  },
  {
    keywords: ['kimberley', 'sol plaatje', 'northern cape'],
    community: 'Kimberley',
    province: 'Northern Cape',
  },
];

function normalizeSchool(raw?: string): string {
  if (typeof raw !== 'string') return '';
  return raw
    .trim()
    .toLowerCase()
    .replace(/['’.,]/g, '')
    .replace(/\s+/g, ' ');
}

function formatYearRangeStr(startStr?: string, endStr?: string): string {
  const s = (startStr || '').replace(/\D/g, '').slice(0, 4);
  const e = (endStr || '').replace(/\D/g, '').slice(0, 4);
  if (s && e && s !== e) return `${s}–${e}`;
  return e || s;
}

function collectSchools(input: {
  schoolName?: string;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  schoolsAttended?: SchoolAttendedEntry[];
}): NormalizedSchoolItem[] {
  const out: NormalizedSchoolItem[] = [];
  const parseYearNum = (val?: string): number | null => {
    const clean = (val || '').replace(/\D/g, '').slice(0, 4);
    if (clean.length !== 4) return null;
    const num = Number(clean);
    return num >= 1900 && num <= 2100 ? num : null;
  };
  if (Array.isArray(input.schoolsAttended)) {
    for (const sa of input.schoolsAttended) {
      const display = (sa.schoolName || '').trim();
      const normalized = normalizeSchool(sa.schoolNameLower || display);
      if (normalized.length >= 2) {
        const startNum = parseYearNum(sa.startYear);
        const endNum = parseYearNum(sa.endYear);
        const yearRange = formatYearRangeStr(sa.startYear, sa.endYear);
        const yearStr = (sa.endYear || sa.startYear || '').replace(/\D/g, '').slice(0, 4);
        out.push({
          normalized,
          displayName: display,
          year: yearStr,
          yearRange,
          startNum: startNum ?? endNum,
          endNum: endNum ?? startNum,
        });
      }
    }
  }
  if (Array.isArray(input.educationHistory)) {
    for (const item of input.educationHistory) {
      const display = (item.institutionName || item.schoolName || '').trim();
      const normalized = normalizeSchool(item.institutionLower || display);
      if (normalized.length >= 2) {
        const startNum = parseYearNum(item.startYear);
        const endNum = parseYearNum(item.endYear || item.year);
        const yearRange = formatYearRangeStr(item.startYear, item.endYear || item.year);
        const yearStr = (item.endYear || item.year || item.startYear || '')
          .replace(/\D/g, '')
          .slice(0, 4);
        if (!out.some((e) => e.normalized === normalized && e.yearRange === yearRange)) {
          out.push({
            normalized,
            displayName: display,
            year: yearStr,
            yearRange,
            startNum: startNum ?? endNum,
            endNum: endNum ?? startNum,
          });
        }
      }
    }
  }
  const primaryNorm = normalizeSchool(input.schoolName);
  const primaryYear = (input.graduationYear || '').replace(/\D/g, '').slice(0, 4);
  const pNum = parseYearNum(primaryYear);
  if (
    primaryNorm.length >= 2 &&
    !out.some((e) => e.normalized === primaryNorm && e.year === primaryYear)
  ) {
    out.push({
      normalized: primaryNorm,
      displayName: (input.schoolName || '').trim(),
      year: primaryYear,
      yearRange: primaryYear,
      startNum: pNum,
      endNum: pNum,
    });
  }
  return out;
}

function inferLocation(
  input: {
    schoolName?: string;
    community?: string;
    province?: string;
    educationHistory?: EducationEntry[];
  },
  schoolsCatalog: School[]
): { community: string; province: string } {
  let community = (input.community || '').trim();
  let province = (input.province || '').trim();
  if (community && province) return { community, province };

  const schoolNames = [
    input.schoolName || '',
    ...(input.educationHistory || []).map((e) => e.schoolName),
  ]
    .map((s) => normalizeSchool(s))
    .filter(Boolean);

  // Check official Schools directory first (exact or substring match)
  for (const sc of schoolsCatalog) {
    const scNorm = normalizeSchool(sc.name);
    if (
      scNorm.length >= 3 &&
      schoolNames.some((sn) => sn === scNorm || sn.includes(scNorm) || scNorm.includes(sn))
    ) {
      if (!community && sc.townshipOrSuburb) community = sc.townshipOrSuburb;
      if (!province && sc.province) province = sc.province;
      if (community && province) return { community, province };
    }
  }

  const haystack = [
    input.schoolName || '',
    input.community || '',
    input.province || '',
    ...(input.educationHistory || []).map((e) => e.schoolName),
  ]
    .join(' ')
    .toLowerCase();

  for (const hint of SA_LOCATION_HINTS) {
    if (hint.keywords.some((kw) => haystack.includes(kw))) {
      if (!community) community = hint.community;
      if (!province) province = hint.province;
      break;
    }
  }

  return { community, province };
}

export interface BuildPeopleYouMayKnowParams {
  currentUser: UserProfile;
  currentUserFirebaseUid?: string;
  serverSuggestedFriends: DiscoveryUser[];
  directoryUsers: UserProfile[];
  matchedPhoneContacts: MatchedSchoolStageContact[];
  cachedDeviceContacts?: CachedDeviceContact[];
  privateChats: PrivateChatThread[];
  recentSearches: string[];
  dismissedIds: string[];
  schools?: School[];
}

export function buildPeopleYouMayKnow(params: BuildPeopleYouMayKnowParams): DiscoveryUser[] {
  const {
    currentUser,
    currentUserFirebaseUid = '',
    serverSuggestedFriends,
    directoryUsers,
    matchedPhoneContacts,
    cachedDeviceContacts = [],
    privateChats,
    recentSearches,
    dismissedIds,
    schools = [],
  } = params;

  const blockedSet = new Set(currentUser.blockedUserIds || []);
  const dismissedSet = new Set(dismissedIds || []);

  // Build existing friends set (accepted contacts + active 1-on-1 chat partners)
  const existingFriendIds = new Set<string>(currentUser.acceptedContactIds || []);
  for (const chat of privateChats) {
    if (chat.participantIds.includes(currentUser.id)) {
      const other = chat.participantIds.find((id) => id !== currentUser.id);
      if (other) existingFriendIds.add(other);
    }
  }

  // Build lookup of synced phone contact user IDs and normalized +27XXXXXXXXX numbers
  const syncedContactUserIds = new Set<string>();
  const syncedContactPhones = new Set<string>();
  const contactNameByUserId = new Map<string, string>();
  for (const m of matchedPhoneContacts) {
    syncedContactUserIds.add(m.user.id);
    if (m.contactName) contactNameByUserId.set(m.user.id, m.contactName);
    if (m.user.phone) {
      const norm = normalizePhonePlus27(m.user.phone);
      if (norm) syncedContactPhones.add(norm);
    }
  }
  for (const cached of cachedDeviceContacts) {
    for (const rawTel of cached.tel || []) {
      const norm = normalizePhonePlus27(rawTel);
      if (norm) syncedContactPhones.add(norm);
    }
  }

  // Merge all unique candidate profiles into a unified pool
  const candidateMap = new Map<string, DiscoveryUser>();
  const directoryById = new Map<string, UserProfile>();

  const myPhoneNorm = currentUser.phone ? normalizePhonePlus27(currentUser.phone) : '';
  const myEmailNorm = (currentUser.email || '').trim().toLowerCase();
  const isSelfCandidate = (id?: string, uid?: string, phone?: string, email?: string) => {
    if (id && (id === currentUser.id || (currentUserFirebaseUid && id === currentUserFirebaseUid))) {
      return true;
    }
    if (
      uid &&
      (uid === currentUser.id || (currentUserFirebaseUid && uid === currentUserFirebaseUid))
    ) {
      return true;
    }
    if (myEmailNorm && email && email.trim().toLowerCase() === myEmailNorm) return true;
    if (myPhoneNorm && phone && normalizePhonePlus27(phone) === myPhoneNorm) return true;
    return false;
  };

  for (const u of directoryUsers) {
    directoryById.set(u.id, u);
    if (isSelfCandidate(u.id, undefined, u.phone, u.email)) continue;
    candidateMap.set(u.id, {
      id: u.id,
      name: u.name,
      username: u.username || u.name.toLowerCase().replace(/\s+/g, ''),
      phone: u.phone || undefined,
      email: u.email || undefined,
      accountKind: u.accountKind || 'public',
      role: u.role,
      schoolName: u.schoolName,
      community: u.community,
      province: u.province,
      educationLevel: u.educationLevel,
      graduationYear: u.graduationYear,
      educationHistory: u.educationHistory,
      schoolsAttended: u.schoolsAttended,
      avatarKey: u.avatarKey,
      isUnder18: u.isUnder18,
      isVerifiedAdult: u.isVerifiedAdult,
      isOnline: u.isOnline,
      lastSeen: u.lastSeen || (u.isOnline ? 'Online' : 'Last seen recently'),
    });
  }

  for (const m of matchedPhoneContacts) {
    if (isSelfCandidate(m.user.id, m.user.uid, m.user.phone, m.user.email)) continue;
    const prev = candidateMap.get(m.user.id);
    candidateMap.set(m.user.id, {
      ...prev,
      ...m.user,
      schoolName: m.user.schoolName || prev?.schoolName,
      graduationYear: m.user.graduationYear || prev?.graduationYear,
      educationHistory:
        m.user.educationHistory && m.user.educationHistory.length > 0
          ? m.user.educationHistory
          : prev?.educationHistory,
      phone: m.user.phone || prev?.phone,
      email: m.user.email || prev?.email,
    });
  }

  for (const s of serverSuggestedFriends) {
    if (isSelfCandidate(s.id, s.uid, s.phone, s.email)) continue;
    const prev = candidateMap.get(s.id);
    candidateMap.set(s.id, {
      ...prev,
      ...s,
      schoolName: s.schoolName || prev?.schoolName,
      community: s.community || prev?.community,
      province: s.province || prev?.province,
      graduationYear: s.graduationYear || prev?.graduationYear,
      educationHistory:
        s.educationHistory && s.educationHistory.length > 0
          ? s.educationHistory
          : prev?.educationHistory,
      schoolsAttended:
        s.schoolsAttended && s.schoolsAttended.length > 0
          ? s.schoolsAttended
          : prev?.schoolsAttended,
      mutualFriendsCount: Math.max(s.mutualFriendsCount || 0, prev?.mutualFriendsCount || 0),
      mutualFriendNames:
        s.mutualFriendNames && s.mutualFriendNames.length > 0
          ? s.mutualFriendNames
          : prev?.mutualFriendNames,
    });
  }

  const viewerSchools = collectSchools(currentUser);
  const viewerLoc = inferLocation(currentUser, schools);
  const cleanRecentSearches = Array.from(
    new Set(
      recentSearches
        .map((q) => q.trim().toLowerCase())
        .filter((q) => q.length >= 2 && !/^[+\d\s()-]+$/.test(q))
    )
  ).slice(0, 20);

  const ranked: DiscoveryUser[] = [];

  for (const candidate of candidateMap.values()) {
    if (isSelfCandidate(candidate.id, candidate.uid, candidate.phone, candidate.email)) continue;
    if (blockedSet.has(candidate.id)) continue;
    if (dismissedSet.has(candidate.id)) continue;
    if (existingFriendIds.has(candidate.id)) continue;

    // 1. Same School + Same Year (SchoolStage Signature Match — Top Priority) & Same School (Different Year)
    const candSchools = collectSchools(candidate);
    let exactClassmateMatch: { school: string; year: string } | null = null;
    let sameSchoolDiffYear: { school: string; year: string; yearGap: number } | null = null;

    for (const vs of viewerSchools) {
      for (const cs of candSchools) {
        const exactSchool = vs.normalized === cs.normalized;
        const partialSchool =
          !exactSchool &&
          vs.normalized.length >= 4 &&
          cs.normalized.length >= 4 &&
          (cs.normalized.includes(vs.normalized) || vs.normalized.includes(cs.normalized));
        if (!exactSchool && !partialSchool) continue;

        const sameExactYear = Boolean(vs.year && cs.year && vs.year === cs.year);
        const overlapsRange = Boolean(
          vs.startNum !== null &&
            vs.endNum !== null &&
            cs.startNum !== null &&
            cs.endNum !== null &&
            Math.max(vs.startNum, cs.startNum) <= Math.min(vs.endNum, cs.endNum)
        );
        if (sameExactYear || overlapsRange) {
          if (!exactClassmateMatch || exactSchool || sameExactYear) {
            exactClassmateMatch = {
              school: cs.displayName || vs.displayName,
              year: cs.yearRange || vs.yearRange || cs.year || vs.year,
            };
          }
        } else {
          const vYr = Number(vs.year);
          const cYr = Number(cs.year);
          const yearGap = vYr && cYr ? Math.abs(vYr - cYr) : 99;
          if (!sameSchoolDiffYear || yearGap < sameSchoolDiffYear.yearGap) {
            sameSchoolDiffYear = {
              school: cs.displayName || vs.displayName,
              year: cs.yearRange || cs.year,
              yearGap,
            };
          }
        }
      }
    }

    // 2. Mutual Friends (combine server mutual count with local friend graph)
    const localProfile = directoryById.get(candidate.id);
    const localMutualIds = (localProfile?.acceptedContactIds || []).filter(
      (fid) => existingFriendIds.has(fid) && fid !== currentUser.id && !blockedSet.has(fid)
    );
    const mutualFriendsCount = Math.max(
      candidate.mutualFriendsCount || 0,
      localMutualIds.length
    );
    const mutualFriendNames =
      candidate.mutualFriendNames && candidate.mutualFriendNames.length > 0
        ? candidate.mutualFriendNames
        : localMutualIds
            .slice(0, 2)
            .map((id) => directoryById.get(id)?.name || '')
            .filter(Boolean);

    // 3. Synced Phone Contacts (+27XXXXXXXXX)
    const normalizedCandPhone = candidate.phone ? normalizePhonePlus27(candidate.phone) : '';
    const isSyncedContact =
      syncedContactUserIds.has(candidate.id) ||
      Boolean(normalizedCandPhone && syncedContactPhones.has(normalizedCandPhone));

    // 4. Recent Name & Surname Searches
    const candNameLower = candidate.name.toLowerCase();
    const candNameParts = candNameLower.split(/\s+/).filter((p) => p.length >= 2);
    const matchedSearchQuery = cleanRecentSearches.find((q) => {
      if (candNameLower.includes(q)) return true;
      const tokens = q.split(/\s+/).filter((t) => t.length >= 2);
      return tokens.length > 0 && tokens.some((qt) => candNameParts.some((np) => np.includes(qt)));
    });

    // 5. Same Community / Province
    const candLoc = inferLocation(candidate, schools);
    const sameCommunity = Boolean(
      viewerLoc.community &&
        candLoc.community &&
        viewerLoc.community.toLowerCase() === candLoc.community.toLowerCase()
    );
    const sameProvince = Boolean(
      viewerLoc.province &&
        candLoc.province &&
        viewerLoc.province.toLowerCase() === candLoc.province.toLowerCase()
    );

    let reason: SuggestedFriendReason | undefined;
    let matchBadge = '';
    let score = 0;
    const secondaryParts: string[] = [];

    if (isSyncedContact) {
      reason = 'contact';
      matchBadge = 'In Your Contacts';
      score = 1200;
      const savedContactName = contactNameByUserId.get(candidate.id);
      if (
        savedContactName &&
        savedContactName.toLowerCase() !== candidate.name.toLowerCase() &&
        !/^[+\d\s()-]+$/.test(savedContactName)
      ) {
        secondaryParts.push(`Saved as ${savedContactName}`);
      }
      if (exactClassmateMatch) {
        score += 60;
        secondaryParts.push(`Same School • ${exactClassmateMatch.school}`);
      } else if (sameSchoolDiffYear) {
        score += 35;
        secondaryParts.push(`Same School • ${sameSchoolDiffYear.school}`);
      }
    } else if (exactClassmateMatch) {
      reason = 'classmate';
      matchBadge = `Same School • ${exactClassmateMatch.school}`;
      score = 1000;
      if (mutualFriendsCount > 0) {
        score += Math.min(mutualFriendsCount, 20) * 5;
        secondaryParts.push(
          `${mutualFriendsCount} mutual friend${mutualFriendsCount === 1 ? '' : 's'}`
        );
      }
      if (matchedSearchQuery) {
        score += 15;
      }
    } else if (mutualFriendsCount > 0) {
      reason = 'mutual';
      matchBadge = `${mutualFriendsCount} mutual friend${mutualFriendsCount === 1 ? '' : 's'}`;
      score = 700 + Math.min(mutualFriendsCount, 50) * 10;
      if (sameSchoolDiffYear) {
        score += 35;
        secondaryParts.push(`Same School • ${sameSchoolDiffYear.school}`);
      } else if (sameCommunity) {
        secondaryParts.push(
          candLoc.province ? `${candLoc.community} · ${candLoc.province}` : candLoc.community
        );
      }
    } else if (matchedSearchQuery) {
      reason = 'recent-search';
      matchBadge = 'Matched your recent search';
      score = 500;
      if (sameSchoolDiffYear) {
        score += 30;
        secondaryParts.push(`Same School • ${sameSchoolDiffYear.school}`);
      } else if (sameCommunity || sameProvince) {
        secondaryParts.push(
          candLoc.community && candLoc.province
            ? `${candLoc.community} · ${candLoc.province}`
            : candLoc.community || candLoc.province
        );
      }
    } else if (sameSchoolDiffYear) {
      reason = 'same-school';
      matchBadge = `Same School • ${sameSchoolDiffYear.school}`;
      const proximityBonus =
        sameSchoolDiffYear.yearGap <= 2 ? 40 : sameSchoolDiffYear.yearGap <= 5 ? 20 : 0;
      score = 400 + proximityBonus;
      if (sameCommunity) {
        secondaryParts.push(
          candLoc.province ? `${candLoc.community} · ${candLoc.province}` : candLoc.community
        );
      }
    } else if (sameCommunity || sameProvince) {
      reason = 'community';
      matchBadge =
        candLoc.community && candLoc.province
          ? `${candLoc.community} · ${candLoc.province}`
          : candLoc.community || candLoc.province;
      score = sameCommunity ? 320 : 250;
    } else if (candidate.suggestionReason && candidate.matchBadge) {
      // Preserve valid server-computed suggestion signal even if local profile lacked a field
      reason = candidate.suggestionReason;
      matchBadge = candidate.matchBadge;
      score = candidate.suggestionScore || 200;
      if (candidate.secondaryReason) secondaryParts.push(candidate.secondaryReason);
    }

    if (reason && score > 0) {
      ranked.push({
        ...candidate,
        isPhoneContact: isSyncedContact,
        community: candidate.community || candLoc.community || undefined,
        province: candidate.province || candLoc.province || undefined,
        matchBadge,
        suggestionReason: reason,
        secondaryReason:
          secondaryParts.length > 0 ? secondaryParts.slice(0, 2).join(' · ') : undefined,
        mutualFriendsCount,
        mutualFriendNames,
        suggestionScore: score,
      });
    }
  }

  ranked.sort(
    (a, b) =>
      (b.suggestionScore || 0) - (a.suggestionScore || 0) ||
      (b.mutualFriendsCount || 0) - (a.mutualFriendsCount || 0) ||
      Number(b.isOnline) - Number(a.isOnline) ||
      a.name.localeCompare(b.name)
  );

  return ranked;
}
