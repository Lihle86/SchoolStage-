import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type {
  ChatMessage,
  CommunityGroup,
  ContactRequest,
  HeadlineNewsItem,
  OfficialPage,
  OfficialPageCategory,
  OfficialPageNotification,
  OfficialPagePost,
  OfficialPageReply,
  OpportunityPostTag,
  OrganizationType,
  PrivateChatThread,
  StatusUpdate,
  YoungStarCreatorRelation,
  YoungStarInquiry,
  YoungStarPage,
  YoungStarTalentCategory,
  YoungStarVerificationStatus,
} from '../src/types.ts';

export interface StoredOfficialPagePost {
  id: string;
  pageId: string;
  organizationCode: string;
  organizationName: string;
  organizationType: OrganizationType;
  pageType?: OfficialPageCategory;
  institutionName?: string;
  departmentName?: string;
  categoryTag?: OpportunityPostTag;
  title?: string;
  authorName: string;
  authorEmail: string;
  text: string;
  eventDateTime?: string;
  location?: string;
  targetDepartment?: string;
  applicationUrl?: string;
  mediaType: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaCaption?: string;
  likedByUserIds: string[];
  replies: OfficialPageReply[];
  createdAt: string;
  createdAtIso?: string;
}

export interface StoredOfficialPage {
  id: string;
  organizationCode: string;
  name: string;
  type: OrganizationType;
  pageType?: OfficialPageCategory;
  institutionName?: string;
  departmentName?: string;
  location: string;
  registrationId: string;
  allowedDomains: string[];
  tagline: string;
  description: string;
  followersCount: number;
  followedByUserIds: string[];
  verified: boolean;
  createdByUid?: string;
  posts: StoredOfficialPagePost[];
}

export interface StoredPagePostNotification {
  id: string;
  pageId: string;
  organizationCode: string;
  organizationName: string;
  organizationType: OrganizationType;
  pageType?: OfficialPageCategory;
  departmentName?: string;
  categoryTag?: OpportunityPostTag;
  title?: string;
  eventDateTime?: string;
  postId: string;
  previewText: string;
  mediaType: 'none' | 'image' | 'video';
  createdAt: string;
  readByUserIds: string[];
}

export interface StoredStatusUpdate {
  id: string;
  ownerId: string;
  ownerType: 'user' | 'school';
  ownerName: string;
  ownerAvatarKey: string;
  schoolName?: string;
  kind: 'photo' | 'video' | 'text';
  text: string;
  mediaKey?: string;
  bgColor?: string;
  visibility: 'Friends only' | 'Public';
  createdAt: string;
  createdAtIso: string;
  likedByUserIds: string[];
  seenByUserIds: string[];
  shares: number;
}

export interface StoredPrivateChatThread extends PrivateChatThread {
  unreadByUserId?: Record<string, number>;
  clearedAtByUserId?: Record<string, number>;
}

export interface StoredYoungStarPage {
  id: string;
  learnerName: string;
  ageOrGrade: string;
  talentCategory: YoungStarTalentCategory;
  headline: string;
  bio: string;
  achievements?: string;
  mediaType: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaCaption?: string;
  schoolId: string;
  schoolName: string;
  province: string;
  areaOrTownship: string;
  creatorUid: string;
  creatorName: string;
  creatorRelation: YoungStarCreatorRelation;
  guardianSchoolConsentConfirmed: boolean;
  verificationStatus: YoungStarVerificationStatus;
  verifiedByName?: string;
  verifiedByRole?: string;
  verifiedAt?: string;
  doeReferenceNumber?: string;
  doeEscalatedAt?: string;
  doeDistrictOrProvince?: string;
  championsCount: number;
  championedByUserIds: string[];
  verificationRequestsCount: number;
  verificationRequestedByUserIds: string[];
  inquiries: YoungStarInquiry[];
  createdAt: string;
  createdAtIso: string;
}

interface ChatsAndSocialDatabaseFile {
  version: number;
  privateThreads: StoredPrivateChatThread[];
  groups: CommunityGroup[];
  statuses: StoredStatusUpdate[];
  contactRequests: ContactRequest[];
  headlines: HeadlineNewsItem[];
  officialPages: StoredOfficialPage[];
  pageNotifications: StoredPagePostNotification[];
  youngStarPages: StoredYoungStarPage[];
  verifiedSchoolsCount: number;
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const SOCIAL_DB_PATH = path.resolve(DATA_DIR, 'chats_and_social.json');
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

function assertConfinedSocialPath(targetPath: string): void {
  const normalizedDataDir = DATA_DIR.endsWith(path.sep) ? DATA_DIR : DATA_DIR + path.sep;
  if (!targetPath.startsWith(normalizedDataDir)) {
    throw new Error('Invalid social database file path outside confined data directory.');
  }
}

let cachedSocialDb: ChatsAndSocialDatabaseFile | null = null;

function buildDefaultOfficialPages(): StoredOfficialPage[] {
  const now = Date.now();
  const inTwoDays = new Date(now + 48 * 60 * 60 * 1000).toISOString();
  const inFiveDays = new Date(now + 120 * 60 * 60 * 1000).toISOString();
  return [
    {
      id: 'page-school123',
      organizationCode: 'SCHOOL123',
      name: 'Khayelitsha High School',
      type: 'School',
      pageType: 'school',
      institutionName: 'Khayelitsha High School',
      location: 'Khayelitsha, Western Cape',
      registrationId: 'EMIS-10948271',
      allowedDomains: ['khayelitshahigh.edu.za', 'khayelitshahigh.co.za'],
      tagline: 'Excellence, Discipline & Community Pride',
      description:
        'Verified public secondary school campus portal connecting learners, parents, and alumni.',
      followersCount: 142,
      followedByUserIds: [],
      verified: true,
      posts: [
        {
          id: 'op-seed-school-event',
          pageId: 'page-school123',
          organizationCode: 'SCHOOL123',
          organizationName: 'Khayelitsha High School',
          organizationType: 'School',
          pageType: 'school',
          categoryTag: 'Upcoming School Event / Celebrity Visit',
          title: 'Inter-School Athletics & Youth Arts Day with Guest Performers',
          authorName: 'Principal M. Ndlovu',
          authorEmail: 'principal@khayelitshahigh.edu.za',
          text: 'All learners, parents, and alumni are invited to our annual Heritage & Athletics Day at the Main Sports Field. Gates open at 08:30 with live youth brass band, guest speakers, and matric talent showcase.',
          eventDateTime: inTwoDays,
          location: 'Khayelitsha High Main Sports Field',
          mediaType: 'none',
          likedByUserIds: [],
          replies: [],
          createdAt: '2h ago',
          createdAtIso: new Date(now - 2 * 60 * 60 * 1000).toISOString(),
        },
      ],
    },
    {
      id: 'page-uct-eng-it',
      organizationCode: 'UCT-ENGIT',
      name: 'UCT Engineering & IT Innovation Hub',
      type: 'University / College',
      pageType: 'university_department',
      institutionName: 'University of Cape Town',
      departmentName: 'Engineering & IT',
      location: 'Rondebosch, Cape Town',
      registrationId: 'DHET-UCT-ENG',
      allowedDomains: ['uct.ac.za'],
      tagline: 'Student Ventures, Robotics & Final-Year Industry Pipelines',
      description:
        'Official faculty updates from Engineering & IT featuring student-led startups, demo days, and graduate engineering placements.',
      followersCount: 215,
      followedByUserIds: [],
      verified: true,
      posts: [
        {
          id: 'op-seed-dept-startup',
          pageId: 'page-uct-eng-it',
          organizationCode: 'UCT-ENGIT',
          organizationName: 'UCT Engineering & IT Innovation Hub',
          organizationType: 'University / College',
          pageType: 'university_department',
          departmentName: 'Engineering & IT',
          categoryTag: 'Department Startup / Student-Led Venture',
          title: 'SolarGrid Student Micro-Inverter Prototype Selected for Seed Showcase',
          authorName: 'Dr. T. Mokoena · Dept Chair',
          authorEmail: 'eng@uct.ac.za',
          text: 'Four final-year Electrical & Computer Engineering students launched SolarGrid SA to deliver affordable backup kits for township classrooms. Join the live pitch and partner networking session this week.',
          eventDateTime: inFiveDays,
          location: 'UCT New Engineering Building, Lab 302',
          targetDepartment: 'Engineering & IT',
          mediaType: 'none',
          likedByUserIds: [],
          replies: [],
          createdAt: '3h ago',
          createdAtIso: new Date(now - 3 * 60 * 60 * 1000).toISOString(),
        },
      ],
    },
    {
      id: 'page-wits-business-media',
      organizationCode: 'WITS-BUS',
      name: 'Wits Business & Digital Media School',
      type: 'University / College',
      pageType: 'university_department',
      institutionName: 'University of the Witwatersrand',
      departmentName: 'Business & Media',
      location: 'Braamfontein, Johannesburg',
      registrationId: 'DHET-WITS-BM',
      allowedDomains: ['wits.ac.za'],
      tagline: 'Preparing South Africa’s Next Generation of Founders & Storytellers',
      description:
        'Department announcements on entrepreneurship grants, broadcast media bursaries, and student sponsorships.',
      followersCount: 168,
      followedByUserIds: [],
      verified: true,
      posts: [
        {
          id: 'op-seed-achievement',
          pageId: 'page-wits-business-media',
          organizationCode: 'WITS-BUS',
          organizationName: 'Wits Business & Digital Media School',
          organizationType: 'University / College',
          pageType: 'university_department',
          departmentName: 'Business & Media',
          categoryTag: 'Student Achievement / Company Sponsorship',
          title: 'Three Honours Media Students Awarded Full Production Lab Sponsorship',
          authorName: 'Prof. N. Dlamini',
          authorEmail: 'media@wits.ac.za',
          text: 'Congratulations to Lerato, Siyabonga, and Amina for winning national broadcast sponsorship covering cameras, studio editing suites, and 12-month mentorship.',
          targetDepartment: 'Business & Media',
          location: 'Wits Braamfontein Campus',
          mediaType: 'none',
          likedByUserIds: [],
          replies: [],
          createdAt: '5h ago',
          createdAtIso: new Date(now - 5 * 60 * 60 * 1000).toISOString(),
        },
      ],
    },
    {
      id: 'page-mzansi-tech-careers',
      organizationCode: 'MZANSITECH',
      name: 'Mzansi Tech & Cloud Partners',
      type: 'Company',
      pageType: 'company',
      institutionName: 'Mzansi Tech & Cloud Partners',
      departmentName: 'Graduate Recruitment & Grants',
      location: 'Johannesburg & Cape Town',
      registrationId: 'CIPC-2021-482910',
      allowedDomains: ['mzansitech.co.za'],
      tagline: 'Hiring Final-Year Graduates & Backing Youth Tech Startups',
      description:
        'Verified corporate partner posting direct graduate hiring pipelines, paid internships, and startup hardware grants.',
      followersCount: 310,
      followedByUserIds: [],
      verified: true,
      posts: [
        {
          id: 'op-seed-grad-hiring',
          pageId: 'page-mzansi-tech-careers',
          organizationCode: 'MZANSITECH',
          organizationName: 'Mzansi Tech & Cloud Partners',
          organizationType: 'Company',
          pageType: 'company',
          departmentName: 'Engineering & IT',
          categoryTag: 'Final-Year Graduate Hiring / Internships',
          title: '2027 Final-Year Software & Cloud Engineering Graduate Programme Open',
          authorName: 'K. van der Merwe · Early Careers',
          authorEmail: 'careers@mzansitech.co.za',
          text: 'We are hiring 25 final-year IT, Computer Science, and Engineering graduates for paid 12-month rotations starting next semester. Fast-track interviews for SchoolStage verified students.',
          targetDepartment: 'Engineering & IT',
          location: 'Cape Town & Sandton (Hybrid)',
          applicationUrl: 'https://schoolstage.co.za/careers/mzansi-tech',
          mediaType: 'none',
          likedByUserIds: [],
          replies: [],
          createdAt: '1h ago',
          createdAtIso: new Date(now - 60 * 60 * 1000).toISOString(),
        },
        {
          id: 'op-seed-equipment-grant',
          pageId: 'page-mzansi-tech-careers',
          organizationCode: 'MZANSITECH',
          organizationName: 'Mzansi Tech & Cloud Partners',
          organizationType: 'Company',
          pageType: 'company',
          departmentName: 'All Departments',
          categoryTag: 'Startup Equipment & Grant Support',
          title: 'R50,000 Campus Startup Hardware & Cloud Credit Grant — Round 2',
          authorName: 'Mzansi Tech Ventures Desk',
          authorEmail: 'grants@mzansitech.co.za',
          text: 'Student-led ventures across schools, TVET colleges, and universities can apply for laptops, 3D printing kits, and R50,000 seed equipment grants. No equity taken.',
          targetDepartment: 'All Departments',
          location: 'Nationwide, South Africa',
          applicationUrl: 'https://schoolstage.co.za/grants/startup-equipment',
          mediaType: 'none',
          likedByUserIds: [],
          replies: [],
          createdAt: '4h ago',
          createdAtIso: new Date(now - 4 * 60 * 60 * 1000).toISOString(),
        },
      ],
    },
    {
      id: 'page-orlando-high',
      organizationCode: 'ORLANDO01',
      name: 'Orlando High School',
      type: 'School',
      pageType: 'school',
      institutionName: 'Orlando High School',
      location: 'Soweto, Gauteng',
      registrationId: 'EMIS-70013191',
      allowedDomains: ['orlandohigh.edu.za'],
      tagline: 'Heritage, Leadership & Academic Honour',
      description: 'Official alumni and campus community hub for Orlando High School.',
      followersCount: 118,
      followedByUserIds: [],
      verified: true,
      posts: [],
    },
    {
      id: 'page-langa-high',
      organizationCode: 'LANGA02',
      name: 'Langa High School',
      type: 'School',
      pageType: 'school',
      institutionName: 'Langa High School',
      location: 'Langa, Western Cape',
      registrationId: 'EMIS-10530244',
      allowedDomains: ['langahigh.edu.za'],
      tagline: 'Rising Together Through Education',
      description: 'Official alumni, sport, and heritage announcements for Langa High School.',
      followersCount: 94,
      followedByUserIds: [],
      verified: true,
      posts: [],
    },
  ];
}

function buildDefaultYoungStarPages(): StoredYoungStarPage[] {
  const now = Date.now();
  return [
    {
      id: 'star-sipho-khayelitsha',
      learnerName: 'Sipho Mthembu',
      ageOrGrade: 'Age 15 · Grade 10',
      talentCategory: 'Sports & Football',
      headline: 'U16 Box-to-Box Midfielder & Top Goalscorer — Western Cape Schools League',
      bio: 'Captain of Khayelitsha High U16 football side. Scored 14 goals across 9 inter-school matches while maintaining top-10 Maths marks. Trains daily at Site B community grounds.',
      achievements: '2026 Metro East District Golden Boot · School Sportsman of the Year',
      mediaType: 'image',
      mediaUrl: 'scene-sport',
      mediaCaption: 'Inter-school district semi-final highlights',
      schoolId: 'page-school123',
      schoolName: 'Khayelitsha High School',
      province: 'Western Cape',
      areaOrTownship: 'Khayelitsha',
      creatorUid: 'coach-khayelitsha-seed',
      creatorName: 'Coach Thabo Nkosi',
      creatorRelation: 'Teacher / Coach',
      guardianSchoolConsentConfirmed: true,
      verificationStatus: 'verified_by_school',
      verifiedByName: 'Principal M. Ndlovu',
      verifiedByRole: 'School Principal · Khayelitsha High School',
      verifiedAt: '2 days ago',
      championsCount: 48,
      championedByUserIds: [],
      verificationRequestsCount: 12,
      verificationRequestedByUserIds: [],
      inquiries: [],
      createdAt: '3d ago',
      createdAtIso: new Date(now - 72 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'star-amogelang-orlando',
      learnerName: 'Amogelang Sithole',
      ageOrGrade: 'Age 14 · Grade 9',
      talentCategory: 'Coding & Science',
      headline: 'Built a Low-Cost Solar Study Lamp & Offline Maths Quiz App for Township Peers',
      bio: 'Self-taught electronics builder and Python coder from Orlando West. Built a recycled-battery study lamp and a lightweight mobile study quiz app that works without airtime for Grade 8–9 classmates.',
      achievements: 'Soweto Youth Science Expo Gold Medal Finalist',
      mediaType: 'image',
      mediaUrl: 'scene-woodwork',
      mediaCaption: 'Prototype solar study lamp & microcontroller workbench',
      schoolId: 'page-orlando-high',
      schoolName: 'Orlando High School',
      province: 'Gauteng',
      areaOrTownship: 'Soweto',
      creatorUid: 'parent-orlando-seed',
      creatorName: 'Nomsa Sithole',
      creatorRelation: 'Parent / Guardian',
      guardianSchoolConsentConfirmed: true,
      verificationStatus: 'awaiting_school_verification',
      championsCount: 31,
      championedByUserIds: [],
      verificationRequestsCount: 19,
      verificationRequestedByUserIds: [],
      inquiries: [],
      createdAt: '6h ago',
      createdAtIso: new Date(now - 6 * 60 * 60 * 1000).toISOString(),
    },
    {
      id: 'star-naledi-langa',
      learnerName: 'Naledi Dlamini',
      ageOrGrade: 'Age 16 · Grade 11',
      talentCategory: 'Music & Drama',
      headline: 'Soprano Soloist & Traditional Marimba Composer Representing Langa Youth Choir',
      bio: 'Lead soprano and marimba arranger whose original isiXhosa choral piece won first place at the Provincial Eisteddfod. Mentors Grade 8 choir beginners every Tuesday and Thursday after school.',
      achievements: 'Western Cape Provincial Eisteddfod 1st Place · National Youth Choir Nominee',
      mediaType: 'image',
      mediaUrl: 'scene-music',
      mediaCaption: 'Provincial choral showcase performance',
      schoolId: 'page-langa-high',
      schoolName: 'Langa High School',
      province: 'Western Cape',
      areaOrTownship: 'Langa',
      creatorUid: 'alumni-langa-seed',
      creatorName: 'Bongani Maseko',
      creatorRelation: 'Alumni',
      guardianSchoolConsentConfirmed: true,
      verificationStatus: 'escalated_to_doe',
      verifiedByName: 'Deputy Principal L. Kheswa',
      verifiedByRole: 'School Coordinator · Langa High School',
      verifiedAt: '5 days ago',
      doeReferenceNumber: 'WCED-YS-2026-041',
      doeEscalatedAt: '1 day ago',
      doeDistrictOrProvince: 'Western Cape Dept. of Education · Metro Central District',
      championsCount: 74,
      championedByUserIds: [],
      verificationRequestsCount: 26,
      verificationRequestedByUserIds: [],
      inquiries: [],
      createdAt: '5d ago',
      createdAtIso: new Date(now - 120 * 60 * 60 * 1000).toISOString(),
    },
  ];
}

function createEmptyDb(): ChatsAndSocialDatabaseFile {
  return {
    version: 2,
    privateThreads: [],
    groups: [],
    statuses: [],
    contactRequests: [],
    headlines: [],
    officialPages: buildDefaultOfficialPages(),
    pageNotifications: [],
    youngStarPages: buildDefaultYoungStarPages(),
    verifiedSchoolsCount: 3,
  };
}

function saveSocialDatabase(db: ChatsAndSocialDatabaseFile): void {
  assertConfinedSocialPath(SOCIAL_DB_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tempPath = path.resolve(DATA_DIR, `chats_and_social.${process.pid}.tmp`);
  assertConfinedSocialPath(tempPath);
  fs.writeFileSync(tempPath, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tempPath, SOCIAL_DB_PATH);
}

function ensureSocialDbLoaded(): ChatsAndSocialDatabaseFile {
  if (cachedSocialDb) return cachedSocialDb;
  assertConfinedSocialPath(SOCIAL_DB_PATH);
  fs.mkdirSync(DATA_DIR, { recursive: true });

  if (fs.existsSync(SOCIAL_DB_PATH)) {
    try {
      const raw = fs.readFileSync(SOCIAL_DB_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<ChatsAndSocialDatabaseFile>;
      if (parsed && typeof parsed === 'object') {
        const existingPages = Array.isArray(parsed.officialPages) ? parsed.officialPages : [];
        const defaultPages = buildDefaultOfficialPages();
        const defaultById = new Map(defaultPages.map((dp) => [dp.id, dp]));
        let didHydrateDefaults = false;
        const hydratedExisting = existingPages.map((ep) => {
          const dp = defaultById.get(ep.id);
          if (!dp) return ep;
          const needsPosts = (!Array.isArray(ep.posts) || ep.posts.length === 0) && dp.posts.length > 0;
          const needsPageType = !ep.pageType && Boolean(dp.pageType);
          if (!needsPosts && !needsPageType) return ep;
          didHydrateDefaults = true;
          return {
            ...ep,
            pageType: ep.pageType || dp.pageType,
            institutionName: ep.institutionName || dp.institutionName,
            departmentName: ep.departmentName || dp.departmentName,
            posts: needsPosts ? dp.posts : ep.posts,
          };
        });
        const existingPageIds = new Set(hydratedExisting.map((p) => p.id));
        const mergedPages = [
          ...hydratedExisting,
          ...defaultPages.filter((dp) => !existingPageIds.has(dp.id)),
        ];
        const existingStars = Array.isArray(parsed.youngStarPages) ? parsed.youngStarPages : [];
        const defaultStars = buildDefaultYoungStarPages();
        const existingStarIds = new Set(existingStars.map((s) => s.id));
        const mergedStars =
          existingStars.length > 0
            ? existingStars
            : [...existingStars, ...defaultStars.filter((ds) => !existingStarIds.has(ds.id))];
        const didAddDefaults =
          didHydrateDefaults ||
          mergedPages.length > existingPages.length ||
          mergedStars.length !== existingStars.length;
        cachedSocialDb = {
          version: typeof parsed.version === 'number' ? Math.max(parsed.version, 2) : 2,
          privateThreads: Array.isArray(parsed.privateThreads) ? parsed.privateThreads : [],
          groups: Array.isArray(parsed.groups) ? parsed.groups : [],
          statuses: Array.isArray(parsed.statuses) ? parsed.statuses : [],
          contactRequests: Array.isArray(parsed.contactRequests) ? parsed.contactRequests : [],
          headlines: Array.isArray(parsed.headlines) ? parsed.headlines : [],
          officialPages: mergedPages,
          pageNotifications: Array.isArray(parsed.pageNotifications) ? parsed.pageNotifications : [],
          youngStarPages: mergedStars,
          verifiedSchoolsCount:
            typeof parsed.verifiedSchoolsCount === 'number'
              ? Math.max(parsed.verifiedSchoolsCount, mergedPages.filter((p) => p.type === 'School').length)
              : mergedPages.filter((p) => p.type === 'School').length,
        };
        if (didAddDefaults) {
          saveSocialDatabase(cachedSocialDb);
        }
        return cachedSocialDb;
      }
    } catch {
      // fall through to clean db
    }
  }

  cachedSocialDb = createEmptyDb();
  saveSocialDatabase(cachedSocialDb);
  return cachedSocialDb;
}

export function getSocialDb(): ChatsAndSocialDatabaseFile {
  return ensureSocialDbLoaded();
}

export function persistSocialDb(): void {
  const db = ensureSocialDbLoaded();
  saveSocialDatabase(db);
}

export function serializePrivateThreadForViewer(
  thread: StoredPrivateChatThread,
  viewerId: string
): PrivateChatThread {
  const clearedAt = thread.clearedAtByUserId?.[viewerId] ?? 0;
  const visibleMessages = thread.messages.filter((m) => {
    if (Array.isArray(m.deletedForUserIds) && m.deletedForUserIds.includes(viewerId)) {
      return false;
    }
    if (clearedAt > 0 && typeof m.createdAtMs === 'number' && m.createdAtMs <= clearedAt) {
      return false;
    }
    return true;
  });
  const lastMsg = visibleMessages[visibleMessages.length - 1];
  const lastMessageText = lastMsg
    ? lastMsg.deletedForEveryone
      ? 'This message was deleted'
      : lastMsg.kind === 'location'
      ? `Location: ${lastMsg.location?.placeName || 'Shared pin'}`
      : lastMsg.kind === 'voice'
      ? 'Voice message'
      : lastMsg.kind === 'audio'
      ? `Music: ${lastMsg.fileName || 'Audio track'}`
      : lastMsg.kind === 'image'
      ? 'Photo'
      : lastMsg.kind === 'video'
      ? 'Video'
      : lastMsg.text || ''
    : thread.lastMessageText || '';
  const lastMessageAt = lastMsg?.timestamp || thread.lastMessageAt || '';
  const updatedAtMs =
    (typeof lastMsg?.createdAtMs === 'number' ? lastMsg.createdAtMs : 0) ||
    thread.updatedAtMs ||
    0;

  return {
    id: thread.id,
    participantIds: thread.participantIds,
    messages: visibleMessages,
    unreadCount: thread.unreadByUserId?.[viewerId] ?? 0,
    lastMessageText,
    lastMessageAt,
    updatedAtMs,
    clearedAtByUserId: thread.clearedAtByUserId,
  };
}

export function getPrivateThreadsForUser(
  viewerId: string,
  isBlockedPair: (a: string, b: string) => boolean
): PrivateChatThread[] {
  const db = ensureSocialDbLoaded();
  return db.privateThreads
    .filter((thread) => {
      if (!thread.participantIds.includes(viewerId)) return false;
      const otherId = thread.participantIds.find((id) => id !== viewerId);
      if (!otherId) return false;
      return !isBlockedPair(viewerId, otherId);
    })
    .map((thread) => serializePrivateThreadForViewer(thread, viewerId))
    .sort((a, b) => (b.updatedAtMs || 0) - (a.updatedAtMs || 0));
}

export function findPrivateThreadById(threadId: string): StoredPrivateChatThread | undefined {
  return ensureSocialDbLoaded().privateThreads.find((t) => t.id === threadId);
}

export function getOrCreatePrivateThread(userA: string, userB: string): PrivateChatThread {
  const db = ensureSocialDbLoaded();
  const existing = db.privateThreads.find(
    (t) => t.participantIds.includes(userA) && t.participantIds.includes(userB)
  );
  if (existing) return serializePrivateThreadForViewer(existing, userA);

  const created: StoredPrivateChatThread = {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    participantIds: [userA, userB],
    messages: [],
    unreadCount: 0,
    unreadByUserId: { [userA]: 0, [userB]: 0 },
  };
  db.privateThreads.unshift(created);
  saveSocialDatabase(db);
  return serializePrivateThreadForViewer(created, userA);
}

export function appendPrivateMessage(
  threadId: string,
  message: ChatMessage
): StoredPrivateChatThread | null {
  const db = ensureSocialDbLoaded();
  const idx = db.privateThreads.findIndex((t) => t.id === threadId);
  if (idx < 0) return null;
  const thread = db.privateThreads[idx];
  if (!thread.messages.some((m) => m.id === message.id)) {
    const normalizedMessage: ChatMessage = {
      ...message,
      status: message.status || 'sent',
      createdAtMs: typeof message.createdAtMs === 'number' ? message.createdAtMs : Date.now(),
      readBy: Array.from(new Set([...(message.readBy || []), message.senderId])),
      deletedForUserIds: Array.isArray(message.deletedForUserIds) ? message.deletedForUserIds : [],
      deletedForEveryone: Boolean(message.deletedForEveryone),
    };
    // Permanent retention: never auto-truncate or auto-delete messages
    thread.messages.push(normalizedMessage);
    if (!thread.unreadByUserId) {
      thread.unreadByUserId = {};
    }
    for (const participantId of thread.participantIds) {
      if (participantId !== message.senderId) {
        thread.unreadByUserId[participantId] =
          (thread.unreadByUserId[participantId] || 0) + 1;
      } else {
        thread.unreadByUserId[participantId] = 0;
      }
    }
    if (idx > 0) {
      db.privateThreads.splice(idx, 1);
      db.privateThreads.unshift(thread);
    }
    saveSocialDatabase(db);
  }
  return thread;
}

export function deletePrivateMessageForMe(
  threadId: string,
  messageId: string,
  viewerId: string
): { thread: PrivateChatThread } | null {
  const db = ensureSocialDbLoaded();
  const thread = db.privateThreads.find((t) => t.id === threadId);
  if (!thread || !thread.participantIds.includes(viewerId)) return null;
  const msg = thread.messages.find((m) => m.id === messageId);
  if (!msg) return null;
  const currentDeleted = Array.isArray(msg.deletedForUserIds) ? msg.deletedForUserIds : [];
  if (!currentDeleted.includes(viewerId)) {
    msg.deletedForUserIds = [...currentDeleted, viewerId];
    saveSocialDatabase(db);
  }
  return { thread: serializePrivateThreadForViewer(thread, viewerId) };
}

export function deletePrivateMessageForEveryone(
  threadId: string,
  messageId: string,
  senderId: string
): {
  thread: StoredPrivateChatThread;
  message: ChatMessage;
  participantIds: [string, string];
} | 'forbidden' | null {
  const db = ensureSocialDbLoaded();
  const thread = db.privateThreads.find((t) => t.id === threadId);
  if (!thread || !thread.participantIds.includes(senderId)) return null;
  const msg = thread.messages.find((m) => m.id === messageId);
  if (!msg) return null;
  if (msg.senderId !== senderId) return 'forbidden';

  msg.kind = 'text';
  msg.text = 'This message was deleted';
  msg.mediaUrl = undefined;
  msg.mediaCaption = undefined;
  msg.fileName = undefined;
  msg.location = undefined;
  msg.voiceNote = undefined;
  msg.deletedForEveryone = true;
  msg.deletedAt = new Date().toISOString();
  saveSocialDatabase(db);

  return {
    thread,
    message: msg,
    participantIds: thread.participantIds,
  };
}

export function clearPrivateThreadForUser(
  threadId: string,
  viewerId: string
): { thread: PrivateChatThread; clearedAt: number } | null {
  const db = ensureSocialDbLoaded();
  const thread = db.privateThreads.find((t) => t.id === threadId);
  if (!thread || !thread.participantIds.includes(viewerId)) return null;
  const now = Date.now();
  if (!thread.clearedAtByUserId) {
    thread.clearedAtByUserId = {};
  }
  thread.clearedAtByUserId[viewerId] = now;
  // Also stamp any legacy messages lacking createdAtMs so they stay cleared for this viewer only
  for (const msg of thread.messages) {
    if (typeof msg.createdAtMs !== 'number') {
      msg.createdAtMs = now - 1;
    }
  }
  if (!thread.unreadByUserId) {
    thread.unreadByUserId = {};
  }
  thread.unreadByUserId[viewerId] = 0;
  saveSocialDatabase(db);
  return {
    thread: serializePrivateThreadForViewer(thread, viewerId),
    clearedAt: now,
  };
}

export function markPrivateThreadDelivered(
  threadId: string,
  receiverId: string,
  specificMessageIds?: string[]
): {
  thread: PrivateChatThread;
  deliveredMessageIds: string[];
  participantIds: [string, string];
} | null {
  const db = ensureSocialDbLoaded();
  const thread = db.privateThreads.find((t) => t.id === threadId);
  if (!thread || !thread.participantIds.includes(receiverId)) return null;
  const specificSet = specificMessageIds ? new Set(specificMessageIds) : null;
  const deliveredMessageIds: string[] = [];
  let changed = false;
  for (const msg of thread.messages) {
    if (msg.senderId === receiverId) continue;
    if (specificSet && !specificSet.has(msg.id)) continue;
    const alreadyRead = Array.isArray(msg.readBy) && msg.readBy.includes(receiverId);
    if (alreadyRead) {
      if (msg.status !== 'read') {
        msg.status = 'read';
        changed = true;
      }
      continue;
    }
    if (!msg.status || msg.status === 'sent') {
      msg.status = 'delivered';
      deliveredMessageIds.push(msg.id);
      changed = true;
    }
  }
  if (changed) {
    saveSocialDatabase(db);
  }
  return {
    thread: serializePrivateThreadForViewer(thread, receiverId),
    deliveredMessageIds,
    participantIds: thread.participantIds,
  };
}

export function markPrivateThreadRead(
  threadId: string,
  viewerId: string
): {
  thread: PrivateChatThread;
  markedMessageIds: string[];
  participantIds: [string, string];
} | null {
  const db = ensureSocialDbLoaded();
  const thread = db.privateThreads.find((t) => t.id === threadId);
  if (!thread || !thread.participantIds.includes(viewerId)) return null;
  if (!thread.unreadByUserId) {
    thread.unreadByUserId = {};
  }
  let changed = false;
  if ((thread.unreadByUserId[viewerId] || 0) !== 0) {
    thread.unreadByUserId[viewerId] = 0;
    changed = true;
  }
  const markedMessageIds: string[] = [];
  for (const msg of thread.messages) {
    if (msg.senderId === viewerId) continue;
    const readList = Array.isArray(msg.readBy) ? msg.readBy : [msg.senderId];
    if (!readList.includes(viewerId)) {
      msg.readBy = [...readList, viewerId];
      msg.status = 'read';
      markedMessageIds.push(msg.id);
      changed = true;
    } else if (msg.status !== 'read' || !Array.isArray(msg.readBy)) {
      msg.readBy = readList;
      msg.status = 'read';
      changed = true;
    }
  }
  if (changed) {
    saveSocialDatabase(db);
  }
  return {
    thread: serializePrivateThreadForViewer(thread, viewerId),
    markedMessageIds,
    participantIds: thread.participantIds,
  };
}

export function getGroupsForUser(
  viewerId: string,
  isBlockedPair: (a: string, b: string) => boolean
): CommunityGroup[] {
  const db = ensureSocialDbLoaded();
  return db.groups
    .filter((g) => g.memberIds.includes(viewerId))
    .map((g) => ({
      ...g,
      messages: g.messages.filter((m) => !isBlockedPair(viewerId, m.senderId)),
    }));
}

export function findGroupById(groupId: string): CommunityGroup | undefined {
  return ensureSocialDbLoaded().groups.find((g) => g.id === groupId);
}

export function createRealGroup(input: {
  name: string;
  description?: string;
  adminUserId: string;
  adminName: string;
  schoolId?: string;
  schoolName?: string;
  memberIds: string[];
}): CommunityGroup {
  const db = ensureSocialDbLoaded();
  const uniqueMembers = Array.from(new Set([input.adminUserId, ...input.memberIds])).filter(Boolean);
  const created: CommunityGroup = {
    id: `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: input.name.trim(),
    schoolId: input.schoolId || 'community',
    schoolName: input.schoolName || 'SchoolStage Community',
    description:
      (input.description || '').trim() || 'Real-time community & school discussion group.',
    adminUserId: input.adminUserId,
    adminName: input.adminName,
    memberIds: uniqueMembers,
    isSchoolApprovedEventGroup: true,
    messages: [],
  };
  db.groups.unshift(created);
  saveSocialDatabase(db);
  return created;
}

export function appendGroupMessage(groupId: string, message: ChatMessage): CommunityGroup | null {
  const db = ensureSocialDbLoaded();
  const group = db.groups.find((g) => g.id === groupId);
  if (!group) return null;
  if (!group.messages.some((m) => m.id === message.id)) {
    group.messages.push({
      ...message,
      createdAtMs: typeof message.createdAtMs === 'number' ? message.createdAtMs : Date.now(),
    });
    saveSocialDatabase(db);
  }
  return group;
}

export function removeMemberFromGroupDb(groupId: string, memberId: string): CommunityGroup | null {
  const db = ensureSocialDbLoaded();
  const group = db.groups.find((g) => g.id === groupId);
  if (!group) return null;
  group.memberIds = group.memberIds.filter((id) => id !== memberId);
  saveSocialDatabase(db);
  return group;
}

function pruneExpiredStatuses(db: ChatsAndSocialDatabaseFile): boolean {
  const now = Date.now();
  const before = db.statuses.length;
  db.statuses = db.statuses.filter((st) => {
    const createdMs = Date.parse(st.createdAtIso);
    if (Number.isNaN(createdMs)) return true;
    return now - createdMs <= TWENTY_FOUR_HOURS_MS;
  });
  return db.statuses.length !== before;
}

export function toClientStatus(st: StoredStatusUpdate, viewerId: string): StatusUpdate {
  const createdMs = Date.parse(st.createdAtIso);
  const remainingHours = Number.isNaN(createdMs)
    ? 24
    : Math.max(1, Math.ceil((TWENTY_FOUR_HOURS_MS - (Date.now() - createdMs)) / (60 * 60 * 1000)));
  return {
    id: st.id,
    ownerId: st.ownerId,
    ownerType: st.ownerType,
    ownerName: st.ownerName,
    ownerAvatarKey: st.ownerAvatarKey,
    schoolName: st.schoolName,
    kind: st.kind,
    text: st.text,
    mediaKey: st.mediaKey,
    bgColor: st.bgColor,
    visibility: st.visibility,
    createdAt: st.createdAt,
    expiresAtLabel: `24h Status · ${remainingHours}h remaining`,
    likes: st.likedByUserIds.length,
    likedByCurrentUser: viewerId ? st.likedByUserIds.includes(viewerId) : false,
    shares: st.shares,
    seen: viewerId ? st.seenByUserIds.includes(viewerId) : false,
  };
}

export function listStatusesForViewer(
  viewerId: string,
  acceptedContactIds: string[],
  isBlockedPair: (a: string, b: string) => boolean
): StatusUpdate[] {
  const db = ensureSocialDbLoaded();
  if (pruneExpiredStatuses(db)) {
    saveSocialDatabase(db);
  }
  return db.statuses
    .filter((st) => {
      if (isBlockedPair(viewerId, st.ownerId)) return false;
      if (st.ownerId === viewerId) return true;
      if (st.visibility === 'Friends only') {
        return acceptedContactIds.includes(st.ownerId);
      }
      return true;
    })
    .map((st) => toClientStatus(st, viewerId));
}

export function createStatusInDb(input: {
  ownerId: string;
  ownerType: 'user' | 'school';
  ownerName: string;
  ownerAvatarKey: string;
  schoolName?: string;
  kind: 'photo' | 'video' | 'text';
  text: string;
  mediaKey?: string;
  bgColor?: string;
  visibility: 'Friends only' | 'Public';
}): StoredStatusUpdate {
  const db = ensureSocialDbLoaded();
  const nowIso = new Date().toISOString();
  const created: StoredStatusUpdate = {
    id: `status-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    ownerId: input.ownerId,
    ownerType: input.ownerType,
    ownerName: input.ownerName,
    ownerAvatarKey: input.ownerAvatarKey,
    schoolName: input.schoolName,
    kind: input.kind,
    text: input.text,
    mediaKey: input.mediaKey,
    bgColor: input.bgColor,
    visibility: input.visibility,
    createdAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    createdAtIso: nowIso,
    likedByUserIds: [],
    seenByUserIds: [input.ownerId],
    shares: 0,
  };
  db.statuses.unshift(created);
  if (db.statuses.length > 200) {
    db.statuses = db.statuses.slice(0, 200);
  }
  saveSocialDatabase(db);
  return created;
}

export function toggleLikeStatusInDb(statusId: string, viewerId: string): StatusUpdate | null {
  const db = ensureSocialDbLoaded();
  const st = db.statuses.find((item) => item.id === statusId);
  if (!st) return null;
  if (st.likedByUserIds.includes(viewerId)) {
    st.likedByUserIds = st.likedByUserIds.filter((id) => id !== viewerId);
  } else {
    st.likedByUserIds.push(viewerId);
  }
  saveSocialDatabase(db);
  return toClientStatus(st, viewerId);
}

export function markStatusSeenInDb(statusId: string, viewerId: string): boolean {
  const db = ensureSocialDbLoaded();
  const st = db.statuses.find((item) => item.id === statusId);
  if (!st) return false;
  if (!st.seenByUserIds.includes(viewerId)) {
    st.seenByUserIds.push(viewerId);
    saveSocialDatabase(db);
  }
  return true;
}

export function incrementStatusShareInDb(statusId: string, viewerId: string): StatusUpdate | null {
  const db = ensureSocialDbLoaded();
  const st = db.statuses.find((item) => item.id === statusId);
  if (!st) return null;
  st.shares += 1;
  saveSocialDatabase(db);
  return toClientStatus(st, viewerId);
}

export function deleteStatusInDb(statusId: string, viewerId: string): 'ok' | 'not_found' | 'forbidden' {
  const db = ensureSocialDbLoaded();
  const st = db.statuses.find((item) => item.id === statusId);
  if (!st) return 'not_found';
  if (st.ownerId !== viewerId) return 'forbidden';
  db.statuses = db.statuses.filter((item) => item.id !== statusId);
  saveSocialDatabase(db);
  return 'ok';
}

export function serializeOfficialPage(page: StoredOfficialPage, viewerId: string): OfficialPage {
  const inferredPageType: OfficialPageCategory =
    page.pageType ||
    (page.type === 'Company'
      ? 'company'
      : page.type === 'University / College'
      ? 'university_department'
      : 'school');
  return {
    id: page.id,
    organizationCode: page.organizationCode,
    name: page.name,
    type: page.type,
    pageType: inferredPageType,
    institutionName: page.institutionName || page.name,
    departmentName: page.departmentName,
    location: page.location,
    registrationId: page.registrationId,
    allowedDomains: page.allowedDomains,
    tagline: page.tagline,
    description: page.description,
    followersCount: page.followersCount + page.followedByUserIds.length,
    followedByCurrentUser: viewerId ? page.followedByUserIds.includes(viewerId) : false,
    verified: page.verified,
    createdByUid: page.createdByUid,
    source: 'server',
    posts: page.posts.map((post) => ({
      id: post.id,
      pageId: post.pageId,
      organizationCode: post.organizationCode,
      organizationName: post.organizationName,
      organizationType: post.organizationType,
      pageType: post.pageType || inferredPageType,
      institutionName: post.institutionName || page.institutionName || page.name,
      departmentName: post.departmentName || page.departmentName,
      categoryTag: post.categoryTag,
      title: post.title,
      authorName: post.authorName,
      authorEmail: post.authorEmail,
      text: post.text,
      eventDateTime: post.eventDateTime,
      location: post.location,
      targetDepartment: post.targetDepartment,
      applicationUrl: post.applicationUrl,
      mediaType: post.mediaType,
      mediaUrl: post.mediaUrl,
      mediaCaption: post.mediaCaption,
      likesCount: post.likedByUserIds.length,
      likedByCurrentUser: viewerId ? post.likedByUserIds.includes(viewerId) : false,
      replies: post.replies,
      createdAt: post.createdAt,
      createdAtIso: post.createdAtIso,
      source: 'server',
    })),
  };
}

export function listContactRequestsForUser(
  viewerId: string,
  isBlockedPair: (a: string, b: string) => boolean
): ContactRequest[] {
  const db = ensureSocialDbLoaded();
  return db.contactRequests.filter((r) => {
    if (r.fromUserId !== viewerId && r.toUserId !== viewerId) return false;
    const otherId = r.fromUserId === viewerId ? r.toUserId : r.fromUserId;
    return !isBlockedPair(viewerId, otherId);
  });
}

export function createContactRequestInDb(
  fromUserId: string,
  toUserId: string,
  message: string
): ContactRequest {
  const db = ensureSocialDbLoaded();
  const existing = db.contactRequests.find(
    (r) =>
      r.fromUserId === fromUserId && r.toUserId === toUserId && r.status === 'pending'
  );
  if (existing) return existing;

  const created: ContactRequest = {
    id: `req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    fromUserId,
    toUserId,
    message,
    createdAt: 'Just now',
    status: 'pending',
  };
  db.contactRequests.unshift(created);
  saveSocialDatabase(db);
  return created;
}

export function serializePageNotificationsForUser(
  viewerId: string
): OfficialPageNotification[] {
  const db = ensureSocialDbLoaded();
  const followedPageIds = new Set(
    db.officialPages
      .filter((p) => p.followedByUserIds.includes(viewerId))
      .map((p) => p.id)
  );
  return db.pageNotifications
    .filter((n) => followedPageIds.has(n.pageId))
    .map((n) => ({
      id: n.id,
      pageId: n.pageId,
      organizationCode: n.organizationCode,
      organizationName: n.organizationName,
      organizationType: n.organizationType,
      pageType: n.pageType,
      departmentName: n.departmentName,
      categoryTag: n.categoryTag,
      title: n.title,
      eventDateTime: n.eventDateTime,
      postId: n.postId,
      previewText: n.previewText,
      mediaType: n.mediaType,
      createdAt: n.createdAt,
      read: n.readByUserIds.includes(viewerId),
    }));
}

export function serializeYoungStarPage(
  star: StoredYoungStarPage,
  viewerId: string
): YoungStarPage {
  const championedIds = Array.isArray(star.championedByUserIds) ? star.championedByUserIds : [];
  const requestedIds = Array.isArray(star.verificationRequestedByUserIds)
    ? star.verificationRequestedByUserIds
    : [];
  const inquiries = Array.isArray(star.inquiries) ? star.inquiries : [];
  return {
    id: star.id,
    learnerName: star.learnerName,
    ageOrGrade: star.ageOrGrade,
    talentCategory: star.talentCategory,
    headline: star.headline,
    bio: star.bio,
    achievements: star.achievements,
    mediaType: star.mediaType || 'none',
    mediaUrl: star.mediaUrl,
    mediaCaption: star.mediaCaption,
    schoolId: star.schoolId,
    schoolName: star.schoolName,
    province: star.province,
    areaOrTownship: star.areaOrTownship,
    creatorUid: star.creatorUid,
    creatorName: star.creatorName,
    creatorRelation: star.creatorRelation,
    guardianSchoolConsentConfirmed: Boolean(star.guardianSchoolConsentConfirmed),
    verificationStatus: star.verificationStatus,
    verifiedByName: star.verifiedByName,
    verifiedByRole: star.verifiedByRole,
    verifiedAt: star.verifiedAt,
    doeReferenceNumber: star.doeReferenceNumber,
    doeEscalatedAt: star.doeEscalatedAt,
    doeDistrictOrProvince: star.doeDistrictOrProvince,
    championsCount: Math.max(star.championsCount || 0, championedIds.length),
    championedByCurrentUser: Boolean(viewerId) && championedIds.includes(viewerId),
    verificationRequestsCount: Math.max(star.verificationRequestsCount || 1, requestedIds.length),
    verificationRequestedByCurrentUser: Boolean(viewerId) && requestedIds.includes(viewerId),
    inquiriesCount: inquiries.length,
    inquiries: inquiries.slice(0, 15),
    createdAt: star.createdAt,
    createdAtIso: star.createdAtIso,
    source: 'server',
  };
}
