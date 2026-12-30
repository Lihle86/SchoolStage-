import {
  Firestore,
  collection,
  doc,
  setDoc,
  addDoc,
  updateDoc,
  query,
  where,
  orderBy,
  getDocs,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
} from "firebase/firestore";
import { buildSearchPrefixes, SearchableMember } from "../utils/smartSearch";

export type SchoolPostCategory =
  | "talented_student"
  | "selected_student"
  | "school_announcement";

export interface SchoolOfficialPost {
  id?: string;
  schoolId: string;
  authorStaffId: string;
  category: SchoolPostCategory;
  studentName: string;
  gradeOrYear: string;
  talentArea: string;
  selectedForPartner?: string;
  caption: string;
  mediaUrl?: string;
  createdAt?: unknown;
}

export interface MemberStatus {
  id?: string;
  authorId: string;
  authorName: string;
  authorAvatarUrl?: string;
  mediaType: "text" | "image" | "video";
  caption?: string;
  mediaUrl?: string;
  expiresAt: number;
}

export interface TalentBadge {
  id: string;
  title: string;
  category: "Sport" | "Academics" | "Arts" | "Leadership" | "Trade";
  awardedBySchoolId: string;
  awardedByRole: string;
  awardedAt: number;
}

export interface MemberSafetyProfile extends SearchableMember {
  isMinor?: boolean;
  schoolId?: string;
  dataLightMode?: boolean;
  talentBadges?: TalentBadge[];
  friends?: string[];
  blockedUsers?: string[];
}

// 1. Save public profile with instant 3-char search tokens ("Lih", "Dud", "LihleDuda", "Dudalihle")
export async function syncPublicProfileWithSearch(
  db: Firestore,
  member: SearchableMember
) {
  const publicRef = doc(db, "public_profiles", member.uid);
  const searchPrefixes = buildSearchPrefixes(member.fullName, member.schoolName);

  await setDoc(
    publicRef,
    {
      ...member,
      searchPrefixes,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

// 2. ONLY verified school staff can post Talented or Selected Students on a School Page
export async function publishOfficialSchoolPost(
  db: Firestore,
  post: SchoolOfficialPost,
  verifiedStaffIds: string[]
) {
  if (!verifiedStaffIds.includes(post.authorStaffId)) {
    throw new Error(
      "Access Denied: Only verified school staff can post on official School Pages."
    );
  }

  return await addDoc(collection(db, "school_pages", post.schoolId, "posts"), {
    ...post,
    createdAt: serverTimestamp(),
  });
}

// 3. Fetch Talented Students or Selected Students for a specific School Page
export async function getSchoolShowcasePosts(
  db: Firestore,
  schoolId: string,
  category: "talented_student" | "selected_student"
) {
  const postsRef = collection(db, "school_pages", schoolId, "posts");
  const q = query(
    postsRef,
    where("category", "==", category),
    orderBy("createdAt", "desc")
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() } as SchoolOfficialPost));
}

// 4. Follow or Unfollow a Verified School Page
export async function toggleFollowSchool(
  db: Firestore,
  userId: string,
  schoolId: string,
  isFollowing: boolean
) {
  const userRef = doc(db, "users", userId);
  const schoolRef = doc(db, "school_pages", schoolId);

  if (isFollowing) {
    await updateDoc(userRef, { followedSchools: arrayRemove(schoolId) });
    await updateDoc(schoolRef, { followers: arrayRemove(userId) });
  } else {
    await updateDoc(userRef, { followedSchools: arrayUnion(schoolId) });
    await updateDoc(schoolRef, { followers: arrayUnion(userId) });
  }
}

// 5. Public members post 24-hour Personal Statuses on their own profile only
export async function postPersonalMemberStatus(
  db: Firestore,
  status: Omit<MemberStatus, "id" | "expiresAt">
) {
  const twentyFourHoursMs = 24 * 60 * 60 * 1000;
  return await addDoc(collection(db, "member_statuses"), {
    ...status,
    expiresAt: Date.now() + twentyFourHoursMs,
    createdAt: serverTimestamp(),
  });
}

// 6. Unfriend & Block Controls
export async function unfriendUser(
  db: Firestore,
  currentUserId: string,
  targetUserId: string
) {
  await updateDoc(doc(db, "users", currentUserId), {
    friends: arrayRemove(targetUserId),
  });
  await updateDoc(doc(db, "users", targetUserId), {
    friends: arrayRemove(currentUserId),
  });
}

export async function blockUser(
  db: Firestore,
  currentUserId: string,
  targetUserId: string
) {
  await unfriendUser(db, currentUserId, targetUserId);
  await updateDoc(doc(db, "users", currentUserId), {
    blockedUsers: arrayUnion(targetUserId),
  });
}

// 7. Youth Mode Guard (Protects under-18 students from unverified adult DMs/calls)
export function canInitiateDirectContact(
  sender: MemberSafetyProfile,
  recipient: MemberSafetyProfile
): { allowed: boolean; reason?: string } {
  if (recipient.blockedUsers?.includes(sender.uid)) {
    return { allowed: false, reason: "This user is unavailable." };
  }
  if (recipient.isMinor && !sender.isMinor) {
    return {
      allowed: false,
      reason:
        "Youth Mode Protection: Adult partners must contact the School Development Desk directly.",
    };
  }
  return { allowed: true };
}

// 8. "People You May Know" Classmate Suggestions
export function getFriendSuggestions(
  currentUser: MemberSafetyProfile,
  allMembers: MemberSafetyProfile[]
): MemberSafetyProfile[] {
  const excluded = new Set([
    currentUser.uid,
    ...(currentUser.friends || []),
    ...(currentUser.blockedUsers || []),
  ]);

  return allMembers
    .filter((m) => !excluded.has(m.uid))
    .map((m) => {
      let score = 0;
      if (
        currentUser.schoolName &&
        m.schoolName?.toLowerCase() === currentUser.schoolName.toLowerCase()
      ) {
        score += 10;
      }
      if (
        currentUser.graduationYear &&
        m.graduationYear === currentUser.graduationYear
      ) {
        score += 5;
      }
      return { member: m, score };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((item) => item.member);
}
