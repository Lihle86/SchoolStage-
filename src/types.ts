export type UserRole =
  | 'Public / Parent / Elder'
  | 'Verified Learner'
  | 'School Admin'
  | 'Brand / Scout Partner'
  | 'Platform Moderator';

export type TalentCategory =
  | 'All'
  | 'Sport'
  | 'Music'
  | 'Dance'
  | 'Woodwork'
  | 'Art'
  | 'Academics';

export type MainTab =
  | 'chats'
  | 'updates'
  | 'find-friends'
  | 'people'
  | 'contacts'
  | 'same-school'
  | 'profile'
  | 'status'
  | 'pages';

export type OrganizationType = 'School' | 'University / College' | 'Company';

export type OfficialPageCategory = 'school' | 'university_department' | 'company';
export type OfficialPageKind = 'School' | 'Company' | 'Department';

export type SchoolInstitutionCategory =
  | 'Primary'
  | 'High School'
  | 'Special Needs'
  | 'TVET'
  | 'University'
  | 'Second-Chance';

export const SCHOOL_INSTITUTION_CATEGORIES: SchoolInstitutionCategory[] = [
  'Primary',
  'High School',
  'Special Needs',
  'TVET',
  'University',
  'Second-Chance',
];

export type OutreachApplicationStatus =
  | 'Pending Response'
  | 'In Discussion'
  | 'Approved'
  | 'Closed';

export const OUTREACH_APPLICATION_STATUSES: OutreachApplicationStatus[] = [
  'Pending Response',
  'In Discussion',
  'Approved',
  'Closed',
];

export interface SchoolOutreachApplication {
  id: string;
  schoolId: string;
  schoolName: string;
  companyName: string;
  industryType: string;
  contactPerson: string;
  contactEmailOrPhone: string;
  opportunityType: string;
  targetGrades: string;
  dateApproached: string;
  notes: string;
  status: OutreachApplicationStatus;
  source: 'coordinator_outreach' | 'company_offer';
  learnerSpots?: number;
  startDate?: string;
  endDate?: string;
  publishedPartnershipId?: string;
  submittedByUid?: string;
  createdAt: string;
  updatedAt: string;
  createdAtIso?: string;
  updatedAtIso?: string;
}

export interface SchoolPartnershipCard {
  id: string;
  schoolId: string;
  schoolName: string;
  companyName: string;
  industryType?: string;
  opportunityType: string;
  targetGrades: string;
  learnerSpots: number;
  startDate: string;
  endDate: string;
  status: 'active' | 'archived';
  outreachApplicationId?: string;
  applicationId?: string;
  notes?: string;
  approvedByName?: string;
  publishedByUid?: string;
  publishedByName?: string;
  createdAt: string;
  createdAtIso?: string;
}

export interface SchoolPartnershipInterest {
  id: string;
  schoolId: string;
  partnershipId: string;
  companyName: string;
  learnerName: string;
  grade: string;
  guardianName: string;
  guardianPhone: string;
  notes?: string;
  consentConfirmed: boolean;
  submittedByUid?: string;
  createdAt: string;
  createdAtIso?: string;
}

export interface SchoolTournamentEvent {
  id: string;
  schoolId: string;
  title: string;
  sportOrDiscipline: string;
  eventDate: string;
  venue: string;
  participatingSchools: string;
  sponsorOrHost?: string;
}

export type OpportunityPostTag =
  | 'Upcoming School Event / Celebrity Visit'
  | 'Student Achievement / Company Sponsorship'
  | 'Department Startup / Student-Led Venture'
  | 'Final-Year Graduate Hiring / Internships'
  | 'Startup Equipment & Grant Support'
  | 'Bursaries'
  | 'Learnerships'
  | 'Internships'
  | 'Grants'
  | 'Career Programs'
  | 'School Events'
  | 'Upcoming Developments'
  | 'Approved Brand Partnerships';

export const OPPORTUNITY_POST_TAGS: OpportunityPostTag[] = [
  'Upcoming School Event / Celebrity Visit',
  'Student Achievement / Company Sponsorship',
  'Department Startup / Student-Led Venture',
  'Final-Year Graduate Hiring / Internships',
  'Startup Equipment & Grant Support',
  'Bursaries',
  'Learnerships',
  'Internships',
  'Grants',
  'Career Programs',
  'School Events',
  'Upcoming Developments',
  'Approved Brand Partnerships',
];

export interface VerifiedOrganization {
  code: string;
  name: string;
  type: OrganizationType;
  allowedDomains: string[];
  location: string;
  registrationId: string; // EMIS or CIPC Registration Number
  description: string;
}

export interface OrgAuthUser {
  id: string;
  fullName: string;
  firstName: string;
  surname: string;
  email: string;
  organizationCode: string;
  organizationName: string;
  organizationType: OrganizationType;
  emailVerified: boolean;
  role: UserRole;
  createdAt: string;
}

export type EducationLevel =
  | 'Primary'
  | 'Primary School'
  | 'High School'
  | 'Special Needs'
  | 'TVET'
  | 'College'
  | 'University'
  | 'University / Graduates';

export interface EducationEntry {
  level: EducationLevel;
  schoolName: string;
  institutionName?: string;
  institutionLower?: string;
  year: string;
  startYear?: string;
  endYear?: string;
}

export interface SchoolAttendedEntry {
  schoolName: string;
  schoolNameLower: string;
  level: EducationLevel;
  startYear: string;
  endYear: string;
}

export interface UserProfile {
  id: string;
  name: string;
  fullName?: string;
  displayName?: string;
  username?: string;
  firstName?: string;
  surname?: string;
  searchName?: string;
  searchFirstName?: string;
  searchSurname?: string;
  fullNameLowercase?: string;
  accountKind?: 'public' | 'org';
  role: UserRole;
  phone: string;
  normalizedPhone?: string;
  phoneNumber?: string;
  phoneVerified?: boolean;
  verified?: boolean;
  email?: string;
  authEmail?: string;
  recoveryEmail?: string;
  verifiedOrgEmail?: string;
  organizationCode?: string;
  organizationName?: string;
  organizationType?: OrganizationType;
  avatarKey: string; // 'custom:...' data URL or preset artwork key
  photoUrl?: string;
  coverPhotoUrl?: string;
  schoolId?: string;
  schoolName?: string;
  community?: string;
  province?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  schoolsAttended?: SchoolAttendedEntry[];
  grade?: string;
  isUnder18?: boolean;
  isVerifiedAdult?: boolean;
  biometricEnabled?: boolean;
  hasHardwareCredential?: boolean;
  fingerprintRawId?: string;
  suspended?: boolean;
  isOnline: boolean;
  lastSeen?: string;
  hideOnlineStatus: boolean;
  followedSchoolIds: string[];
  followedPartnerIds: string[];
  acceptedContactIds: string[];
  friends?: string[];
  blockedUserIds: string[];
  parentOfLearnerIds?: string[];
  inviteCode: string;
  bio?: string;
}

export type SuggestedFriendReason =
  | 'classmate'
  | 'mutual'
  | 'contact'
  | 'recent-search'
  | 'same-school'
  | 'community';

export interface DiscoveryUser {
  id: string;
  uid?: string;
  name: string;
  fullName?: string;
  displayName?: string;
  firstName?: string;
  surname?: string;
  lastName?: string;
  searchName?: string;
  searchFirstName?: string;
  searchSurname?: string;
  fullNameLowercase?: string;
  username: string;
  phone?: string;
  accountKind: 'public' | 'org';
  role: UserRole;
  schoolName?: string;
  institutionLowers?: string[];
  community?: string;
  province?: string;
  educationLevel?: EducationLevel;
  graduationYear?: string;
  educationHistory?: EducationEntry[];
  schoolsAttended?: SchoolAttendedEntry[];
  isPhoneContact?: boolean;
  matchBadge?: string;
  suggestionReason?: SuggestedFriendReason;
  secondaryReason?: string;
  mutualFriendsCount?: number;
  mutualFriendNames?: string[];
  suggestionScore?: number;
  avatarKey: string;
  photoUrl?: string;
  isCloudUser?: boolean;
  isUnder18?: boolean;
  isVerifiedAdult?: boolean;
  isOnline: boolean;
  lastSeen: string;
  email?: string;
  lastSeenMs?: number;
  updatedAtMs?: number;
}

export interface MatchedSchoolStageContact {
  contactName: string;
  matchedBy: 'phone' | 'email';
  user: DiscoveryUser;
}

export interface InviteContactCandidate {
  id: string;
  name: string;
  phone?: string;
  email?: string;
}

export interface OfficialPageReply {
  id: string;
  authorName: string;
  authorEmail: string;
  organizationCode: string;
  organizationName: string;
  text: string;
  createdAt: string;
}

export interface OfficialPagePost {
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
  mediaType?: 'none' | 'image' | 'video';
  mediaUrl?: string;
  mediaCaption?: string;
  verifiedLocation?: {
    latitude: number;
    longitude: number;
    timestamp: string;
  };
  verificationStatus?: 'verified' | 'unverified';
  likesCount: number;
  likedByCurrentUser: boolean;
  replies: OfficialPageReply[];
  createdAt: string;
  createdAtIso?: string;
  source?: 'cloud' | 'server';
}

export interface OfficialPageNotification {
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
  mediaType?: 'none' | 'image' | 'video';
  createdAt: string;
  read: boolean;
}

export interface OfficialPage {
  id: string;
  organizationCode: string;
  name: string;
  officialName?: string;
  type: OrganizationType;
  pageType?: OfficialPageCategory;
  category?: OfficialPageKind;
  institutionCategory?: SchoolInstitutionCategory;
  country?: string;
  provinceCity?: string;
  institutionName?: string;
  departmentName?: string;
  location: string;
  registrationId: string;
  registrationOrEmisNumber?: string;
  verifiedDomain?: string;
  logoUrl?: string;
  coverUrl?: string;
  allowedDomains: string[];
  tagline: string;
  description: string;
  followersCount: number;
  followedByCurrentUser?: boolean;
  verified: boolean;
  createdByUid?: string;
  source?: 'cloud' | 'server';
  posts: OfficialPagePost[];
  tournaments?: SchoolTournamentEvent[];
}

export type YoungStarTalentCategory =
  | 'Sports & Football'
  | 'Music & Drama'
  | 'Coding & Science'
  | 'Art & Design'
  | 'Academics & Leadership';

export const YOUNG_STAR_TALENT_CATEGORIES: YoungStarTalentCategory[] = [
  'Sports & Football',
  'Music & Drama',
  'Coding & Science',
  'Art & Design',
  'Academics & Leadership',
];

export type YoungStarVerificationStatus =
  | 'awaiting_school_verification'
  | 'verified_by_school'
  | 'escalated_to_doe';

export type YoungStarCreatorRelation =
  | 'Parent / Guardian'
  | 'Teacher / Coach'
  | 'Neighbor / Community Member'
  | 'Alumni'
  | 'Student (Self)';

export const YOUNG_STAR_CREATOR_RELATIONS: YoungStarCreatorRelation[] = [
  'Parent / Guardian',
  'Teacher / Coach',
  'Neighbor / Community Member',
  'Alumni',
  'Student (Self)',
];

export type YoungStarInquiryType =
  | 'Sponsorship'
  | 'Scouting / Trials'
  | 'Mentorship'
  | 'Equipment / Bursary';

export interface YoungStarInquiry {
  id: string;
  inquiryType: YoungStarInquiryType;
  senderName: string;
  senderOrganization?: string;
  message: string;
  routedTo: string;
  createdAt: string;
}

export interface YoungStarPage {
  id: string;
  learnerName: string;
  ageOrGrade: string;
  talentCategory: YoungStarTalentCategory;
  headline: string;
  bio: string;
  achievements?: string;
  mediaType?: 'none' | 'image' | 'video';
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
  championedByCurrentUser?: boolean;
  verificationRequestsCount: number;
  verificationRequestedByCurrentUser?: boolean;
  inquiriesCount?: number;
  inquiries?: YoungStarInquiry[];
  createdAt: string;
  createdAtIso?: string;
  source?: 'cloud' | 'server';
}

export interface School {
  id: string;
  name: string;
  townshipOrSuburb: string;
  province: string;
  motto: string;
  emisNumber: string;
  officialDomain: string;
  isVerified: boolean;
  locationConfirmed: boolean;
  qrVerified?: boolean;
  qrToken?: string;
  principalName?: string;
  address: string;
  coordinates: { lat: number; lng: number };
  crestKey: string;
  followersCount: number;
  verifiedLearnersCount: number;
  adminUserId: string;
  establishedYear: string;
}

export interface TalentPost {
  id: string;
  type: 'talent' | 'archive' | 'event';
  authorId: string;
  authorName: string;
  authorAvatarKey: string;
  schoolId: string;
  schoolName: string;
  category: Exclude<TalentCategory, 'All'> | 'Heritage Archive' | 'School Event';
  title: string;
  caption: string;
  mediaKey: string; // preset illustration key or data URL
  mediaType: 'photo' | 'video';
  isVerifiedOriginal: boolean;
  isFlaggedForReview?: boolean;
  flagReason?: string;
  isLockedArchive: boolean;
  likes: number;
  likedByCurrentUser?: boolean;
  shares: number;
  createdAt: string;
  uniformVerified: boolean;
}

export interface SpotlightItem {
  id: string;
  learnerId: string;
  learnerName: string;
  learnerAvatarKey: string;
  schoolId: string;
  schoolName: string;
  campaignType: 'Brand campaigns' | 'Bus wraps' | 'Clinic pamphlets' | 'Sports trials';
  partnerName: string;
  title: string;
  summary: string;
  mediaKey: string;
  notifiedCount: number;
  notifiedByCurrentUser?: boolean;
}

export interface StatusUpdate {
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
  expiresAtLabel?: string;
  likes: number;
  likedByCurrentUser?: boolean;
  shares: number;
  seen?: boolean;
}

export interface SharedLocation {
  placeName: string;
  address: string;
  lat: number;
  lng: number;
  timestamp: string;
}

export interface VoiceNotePayload {
  durationSec: number;
  waveform: number[];
  audioUrl?: string;
  label: string;
}

export type MessageDeliveryStatus = 'sending' | 'sent' | 'delivered' | 'read';

export interface MissedCallRecord {
  id: string;
  peerUserId: string;
  peerName: string;
  callType: CallType;
  timestamp: string;
  threadId?: string;
  createdAtMs?: number;
}

export interface OfflineCatchUpSummary {
  totalMessages: number;
  totalMissedCalls: number;
  totalVoiceMissed: number;
  totalVideoMissed: number;
  totalFollowedPosts: number;
  syncedAt: string;
  messageItems: Array<{
    threadId: string;
    peerName: string;
    unreadCount: number;
    preview: string;
  }>;
  missedCallItems: MissedCallRecord[];
  pageItems: Array<{
    pageId: string;
    organizationName: string;
    title: string;
  }>;
}

export type TypingActivityStatus = 'typing' | 'recording' | null;

export interface ChatMessage {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatarKey: string;
  kind: 'text' | 'location' | 'voice' | 'image' | 'video' | 'audio';
  status?: MessageDeliveryStatus;
  pendingOffline?: boolean;
  isForwarded?: boolean;
  forwardedFrom?: string;
  text?: string;
  location?: SharedLocation;
  voiceNote?: VoiceNotePayload;
  mediaUrl?: string;
  mediaCaption?: string;
  fileName?: string;
  timestamp: string;
  createdAtMs?: number;
  deliveredAt?: number;
  readAt?: number;
  readBy?: string[];
  deletedForUserIds?: string[];
  deletedForEveryone?: boolean;
  deletedAt?: string;
}

export interface ForwardChatTarget {
  type: 'private' | 'group';
  userId?: string;
  chatId?: string;
  groupId?: string;
  name?: string;
}

export type CallType = 'audio' | 'video';

export interface CallSessionState {
  callId: string;
  callType: CallType;
  targetType: 'private' | 'group';
  targetId: string; // chatId or groupId
  peerUserId: string;
  peerName: string;
  peerAvatarKey: string;
  direction: 'outgoing' | 'incoming';
  status: 'ringing' | 'connecting' | 'connected' | 'local-preview' | 'ended';
  remoteOffer?: RTCSessionDescriptionInit;
  createdAtMs?: number;
}

export interface PrivateChatThread {
  id: string;
  participantIds: [string, string];
  messages: ChatMessage[];
  unreadCount: number;
  lastMessageText?: string;
  lastMessageAt?: string;
  updatedAtMs?: number;
  typingStatus?: Record<string, TypingActivityStatus>;
  typingUpdatedAt?: Record<string, number>;
  clearedAtByUserId?: Record<string, number>;
}

export interface CommunityGroup {
  id: string;
  name: string;
  photoUrl?: string;
  schoolId: string;
  schoolName: string;
  description: string;
  adminUserId: string;
  adminName: string;
  memberIds: string[];
  isSchoolApprovedEventGroup: boolean;
  messages: ChatMessage[];
}

export interface ContactRequest {
  id: string;
  fromUserId: string;
  toUserId: string;
  senderName?: string;
  senderSchool?: string;
  message: string;
  createdAt: string;
  createdAtMs?: number;
  status: 'pending' | 'accepted' | 'declined' | 'blocked';
  source?: 'firestore' | 'server';
}

export interface BrandOpportunity {
  id: string;
  partnerName: string;
  sector:
    | 'Government Department'
    | 'SABC & Programs'
    | 'Big Brand / Private'
    | 'Civic & City'
    | 'Transport Fleet'
    | 'Sports & Trials'
    | 'Broadcasting'
    | 'Healthcare & Clinic';
  title: string;
  description: string;
  requirements: string;
  location: string;
  deadline: string;
  uniformRequired: boolean;
  nominations: {
    schoolName: string;
    learnerName: string;
    nominatedBy: string;
    timestamp: string;
  }[];
}

export interface SchoolAreaInvite {
  id: string;
  schoolName: string;
  area: string;
  province: string;
  contactNumber: string;
  submittedBy: string;
  submittedAt: string;
  supporters: number;
  status: 'Requested' | 'Outreach Scheduled' | 'Verification Pending';
}

export interface ModerationReport {
  id: string;
  targetType: 'post' | 'chat' | 'group' | 'profile' | 'media' | 'invitation';
  targetId: string;
  targetTitle: string;
  reason: string;
  reportedBy: string;
  createdAt: string;
  status: 'Pending Review' | 'Approved Original' | 'Removed / Resolved';
}

export interface AppAlert {
  id: string;
  kind: 'headline' | 'frontpage' | 'safety' | 'verification' | 'invite';
  title: string;
  body: string;
  timestamp: string;
  read: boolean;
  schoolId?: string;
  actorUserId?: string;
  requestId?: string;
}

export type HeadlineNewsCategory =
  | 'Celebrity Visit'
  | 'School Activity'
  | 'Government Partnership'
  | 'SABC & Programs'
  | 'Big Brand & Private'
  | 'Declined / Refused';

export interface HeadlineNewsItem {
  id: string;
  category: HeadlineNewsCategory;
  headline: string;
  details: string;
  schoolId?: string;
  schoolName?: string;
  partnerOrGuest?: string;
  entityKind?:
    | 'Government Department'
    | 'Celebrity'
    | 'SABC / Media'
    | 'Big Brand'
    | 'Private Company'
    | 'School';
  responseStatus?: 'agreed' | 'declined' | 'refused-publication';
  eventDate?: string;
  postedBy: string;
  createdAt: string;
  isLivePinned?: boolean;
}

export interface PartnerResponseRecord {
  id: string;
  entityName: string;
  entityKind:
    | 'Government Department'
    | 'Celebrity'
    | 'SABC / Media'
    | 'Big Brand'
    | 'Private Company';
  topic: string;
  responseStatus:
    | 'Agreed'
    | 'Negative Response / Declined'
    | 'Refused Answer to Be Published';
  summary: string;
  updatedAt: string;
  recordedBy: string;
}

export type PartnerCategory =
  | 'Government Departments'
  | 'PSL Football Clubs'
  | 'Musicians / Artists'
  | 'Private Companies'
  | 'Public Entities'
  | 'SAPS / Metro Police'
  | 'Hospitals'
  | 'Broadcasters'
  | 'Sports Organisations';

export interface VerifiedPartner {
  id: string;
  name: string;
  category: PartnerCategory;
  avatarKey: string;
  verified: boolean;
  approvalStatus: 'Approved' | 'Pending Approval' | 'Suspended';
  description: string;
  followersCount: number;
  schoolsFollowedCount: number;
  upcomingVisits: string[];
  partnershipStatus: 'Active Partner' | 'Open to Invites' | 'Campus Safety Partner' | 'Pending Review';
  officialContactLabel: string;
  isDemo?: boolean;
}

export type InviteStatus = 'pending' | 'accepted' | 'declined';

export interface SchoolInvitation {
  id: string;
  schoolId: string;
  schoolName: string;
  schoolEmis: string;
  partnerId?: string;
  partnerName: string;
  partnerCategory: PartnerCategory;
  eventName: string;
  eventDate: string;
  eventVenue: string;
  expectedAudience: string;
  message: string;
  contactPerson: string;
  contactNumber: string;
  status: InviteStatus;
  declinePermissionVerified?: boolean;
  isDemo?: boolean;
  createdAt: string;
  updatedAt: string;
  sentByUserId: string;
}

export interface PoliceSafetyRequest {
  id: string;
  schoolId: string;
  schoolName: string;
  schoolEmis: string;
  schoolAddress: string;
  eventName: string;
  eventDate: string;
  expectedLearners: string;
  expectedParentsVisitors: string;
  expectedGuest: string;
  requestedSupport: string[];
  recipientType:
    | 'Local SAPS Station'
    | 'Metro Police'
    | 'School Safety Committee'
    | 'Relevant Government Department';
  recipientName: string;
  contactPerson: string;
  contactNumber: string;
  principalName: string;
  letterBody: string;
  status: 'sent' | 'acknowledged';
  isDemo?: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  actorName: string;
  actorRole: UserRole | 'System Guard';
  target: string;
  timestamp: string;
}

export interface CommunityStats {
  founderEmail: string;
  officialDomain: string;
  registeredMembersCount: number;
  verifiedSchoolsCount: number;
}



