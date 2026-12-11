# SchoolStage Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity**: Every authenticated read/write requires `request.auth != null` and `request.auth.token.email_verified == true`.
2. **PII Split Isolation**: Raw phone numbers (`+27XXXXXXXXX`) and emails reside exclusively in `/users/{userId}` (readable only by `request.auth.uid == userId`, `allow list: if false`). Searchable directory documents in `/public_profiles/{profileId}` contain zero phone or email fields, and exact-phone search uses `/phone_lookup/{phoneHash}` (`allow list: if false`, keyed by 64-char SHA-256 hex digest with zero raw phone numbers inside).
3. **Master Gate on Subcollections**:
   - `/privateThreads/{threadId}/messages/{messageId}` checks `get(/databases/$(database)/documents/privateThreads/$(threadId)).data` (`uidA == request.auth.uid || uidB == request.auth.uid`).
   - `/groups/{groupId}/messages/{messageId}` checks `exists(/databases/$(database)/documents/groups/$(groupId)/members/$(request.auth.uid))`.
   - `/users/{userId}/contacts/{peerUid}` checks `request.auth.uid == userId` and `exists(/databases/$(database)/documents/users/$(userId))`.
4. **Atomicity (`existsAfter`)**: Creating `/phone_lookup/{phoneHash}` requires `existsAfter(/databases/$(database)/documents/users/$(request.auth.uid))` so phone index entries cannot exist without an owner user record. Creating `/groups/{groupId}/members/{memberUid}` requires `existsAfter(/databases/$(database)/documents/groups/$(groupId))`.
5. **Immutable & Terminal Locks**:
   - `createdAt` must equal `request.time` on `create` and must remain immutable (`incoming().createdAt == existing().createdAt`) on `update`.
   - `updatedAt` must equal `request.time` on both `create` and `update`.
   - `ownerUid` / `uid` / `senderUid` / `uidA` / `uidB` / `adminUid` / `fromUid` / `toUid` are immutable after creation.
   - `contactRequests/{requestId}` locks against updates once `status != 'pending'`.
6. **Zero Unbounded Lists & Strict Input Sizes**:
   - Every string validates `is string` and `.size()` bounds.
   - Document IDs are validated with `isValidId(id)` (`size() <= 128 && matches('^[a-zA-Z0-9_\\-]+$')`).
   - Group membership uses subcollections rather than unbounded arrays; `privateThreads` strictly checks `participantUids.size() == 2 && participantUids[0] == uidA && participantUids[1] == uidB`.
   - `educationHistory` is bounded (`size() <= 10`) with validated level/schoolName/year fields; `privateThreads/{threadId}/messages/{messageId}` restricts receiver updates strictly to `sent -> delivered` or `readByPeer: false -> true` (`status: 'read'`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unverified Email Token Write**: Writing `/public_profiles/{uid}` when `request.auth.token.email_verified == false` -> `PERMISSION_DENIED`.
2. **Shadow / Ghost Field Injection**: Creating `/public_profiles/{uid}` with all valid fields plus `"isAdmin": true` or `"isVerified": true` -> `PERMISSION_DENIED`.
3. **Cross-User PII Read**: Authenticated user `alice` reading `/users/bob` -> `PERMISSION_DENIED`.
4. **Phone Index Scraping**: Authenticated user running `list` on `/phone_lookup` -> `PERMISSION_DENIED`.
5. **Invalid Leading-Zero Phone Number**: Creating `/users/{uid}` with `phone: "0841234567"` or `phone: "+270841234567"` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Creating `/public_profiles/..%2Fadmin` or a 300-char document ID -> `PERMISSION_DENIED`.
7. **Orphan Message Injection**: Non-participant `eve` writing a message into `/privateThreads/alice__bob/messages/msg1` -> `PERMISSION_DENIED`.
8. **Sender Spoofing**: Participant `bob` creating a message in `/privateThreads/alice__bob/messages/msg2` with `senderUid: "alice"` -> `PERMISSION_DENIED`.
9. **Client Timestamp Forgery**: Creating a status or message with a backdated `createdAt` (`Timestamp.fromMillis(0)`) instead of `serverTimestamp()` -> `PERMISSION_DENIED`.
10. **Immutable Ownership Tampering**: Updating `/statuses/{statusId}` to change `ownerUid` or `createdAt` -> `PERMISSION_DENIED`.
11. **Terminal State Bypass on Contact Request**: Attempting to update a `/contactRequests/{requestId}` from `'declined'` back to `'accepted'` -> `PERMISSION_DENIED`.
12. **Blanket Unscoped Query**: Running `list` on `/privateThreads` or `/contactRequests` or `/callSignals` without constraining `where` to the caller's UID -> `PERMISSION_DENIED`.
13. **Young Star Unconsented or Pre-Verified Creation**: Creating `/youngStarPages/{starId}` with `guardianSchoolConsentConfirmed: false` or `verificationStatus: 'verified_by_school'` -> `PERMISSION_DENIED`.
14. **Young Star Verification Forgery or Terminal Reversal**: A non-org member trying to flip `verificationStatus` to `'verified_by_school'` or modifying status after `'escalated_to_doe'` -> `PERMISSION_DENIED`.
