import {
  AppAlert,
  AuditLogEntry,
  CommunityGroup,
  CommunityStats,
  ContactRequest,
  HeadlineNewsItem,
  ModerationReport,
  PrivateChatThread,
  School,
  StatusUpdate,
  TalentPost,
  UserProfile,
  VerifiedPartner,
} from '../types';

export const SA_PROVINCES = [
  'Western Cape',
  'Eastern Cape',
  'Gauteng',
  'KwaZulu-Natal',
  'Limpopo',
  'Mpumalanga',
  'North West',
  'Free State',
  'Northern Cape',
];

export const MEETING_SPOT_PRESETS = [
  {
    placeName: 'Khayelitsha Special School Main Gate',
    address: 'Walter Sisulu Rd, Khayelitsha, Cape Town, 7784',
    lat: -34.0394,
    lng: 18.6754,
  },
  {
    placeName: 'Khayelitsha High School Hall',
    address: 'Spine Rd & Lansdowne Rd, Khayelitsha, 7784',
    lat: -34.0421,
    lng: 18.6682,
  },
  {
    placeName: 'Cape Town Station Golden Arrow Concourse',
    address: 'Adderley St, Cape Town City Centre, 8001',
    lat: -33.9221,
    lng: 18.4265,
  },
  {
    placeName: 'Noluthando School Administration Office',
    address: 'Bongweni Crescent, Khayelitsha, 7784',
    lat: -34.0468,
    lng: 18.6819,
  },
];

export const INITIAL_COMMUNITY_STATS: CommunityStats = {
  founderEmail: 'dudalihle9@gmail.com',
  officialDomain: 'schoolstage.co.za',
  registeredMembersCount: 0,
  verifiedSchoolsCount: 0,
};

export const INITIAL_DIRECTORY_USERS: UserProfile[] = [];
export const INITIAL_SCHOOLS: School[] = [];
export const INITIAL_POSTS: TalentPost[] = [];
export const INITIAL_STATUSES: StatusUpdate[] = [];
export const INITIAL_PRIVATE_CHATS: PrivateChatThread[] = [];
export const INITIAL_GROUPS: CommunityGroup[] = [];
export const INITIAL_CONTACT_REQUESTS: ContactRequest[] = [];
export const INITIAL_REPORTS: ModerationReport[] = [];
export const INITIAL_ALERTS: AppAlert[] = [];
export const INITIAL_HEADLINE_NEWS: HeadlineNewsItem[] = [];
export const INITIAL_VERIFIED_PARTNERS: VerifiedPartner[] = [];
export const INITIAL_AUDIT_LOG: AuditLogEntry[] = [];
