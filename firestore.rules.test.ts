/**
 * Phase 0 Payload-First Security TDD Suite for SchoolStage Firestore Rules
 *
 * Verifies the 12 Dirty Dozen adversarial payloads against the Firebase Emulator
 * (`@firebase/rules-unit-testing`) when run in an environment with Firestore Emulator.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expected: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_SCENARIOS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unverified email token write to public_profiles',
    collectionPath: 'public_profiles/alice',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'alice', name: 'Alice', visibility: 'directory' },
  },
  {
    id: 2,
    name: 'Shadow ghost field injection (isAdmin: true)',
    collectionPath: 'public_profiles/alice',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'alice', name: 'Alice', isAdmin: true },
  },
  {
    id: 3,
    name: 'Cross-user PII read on /users/bob by alice',
    collectionPath: 'users/bob',
    operation: 'get',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Phone lookup scraping via list query',
    collectionPath: 'phone_lookup',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Invalid leading-zero SA phone stored in /users/alice',
    collectionPath: 'users/alice',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'alice', phone: '+270841234567' },
  },
  {
    id: 6,
    name: 'ID poisoning with oversized invalid document ID',
    collectionPath: `public_profiles/${'x'.repeat(200)}`,
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { uid: 'alice', name: 'Alice' },
  },
  {
    id: 7,
    name: 'Orphan message write by non-participant eve',
    collectionPath: 'privateThreads/alice__bob/messages/msg1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { senderUid: 'eve', kind: 'text', text: 'intrusion' },
  },
  {
    id: 8,
    name: 'Message senderUid spoofing by participant bob',
    collectionPath: 'privateThreads/alice__bob/messages/msg2',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { senderUid: 'alice', kind: 'text', text: 'spoofed' },
  },
  {
    id: 9,
    name: 'Backdated client timestamp forgery on status creation',
    collectionPath: 'statuses/st1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: { ownerUid: 'alice', createdAt: '1970-01-01T00:00:00Z' },
  },
  {
    id: 10,
    name: 'Immutable ownerUid tampering on status update',
    collectionPath: 'statuses/st1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { ownerUid: 'bob' },
  },
  {
    id: 11,
    name: 'Terminal state reversal on declined contact request',
    collectionPath: 'contactRequests/req1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: { status: 'accepted' },
  },
  {
    id: 12,
    name: 'Unscoped blanket list query on privateThreads',
    collectionPath: 'privateThreads',
    operation: 'list',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Young Star creation without guardian/school consent or pre-verified status',
    collectionPath: 'youngStarPages/star1',
    operation: 'create',
    expected: 'PERMISSION_DENIED',
    payload: {
      creatorUid: 'alice',
      guardianSchoolConsentConfirmed: false,
      verificationStatus: 'verified_by_school',
    },
  },
  {
    id: 14,
    name: 'Young Star verification state shortcutting to escalated_to_doe without org role',
    collectionPath: 'youngStarPages/star1',
    operation: 'update',
    expected: 'PERMISSION_DENIED',
    payload: {
      verificationStatus: 'escalated_to_doe',
    },
  },
];
