# Security Specification — MCA Mon Verset de l'Année

## 1. Data Invariants
1. **Admin RBAC & Bootstrap Integrity**: Only verified users (`email_verified == true`) listed as active in `/admins/{uid}` (or the verified bootstrap `SUPER_ADMIN`) have administrative privileges. Only `SUPER_ADMIN` can manage `/admins` and `/adminInvites`. Non-admins can never self-escalate roles.
2. **Strict PII Isolation**: Participant names paired with email addresses (`/editions/{year}/participants/{emailHash}`) and deletion requests (`/deletionRequests`) are strictly readable/listable only by authenticated active admins. Email addresses are used exclusively for participant identification and duplicate prevention, never for sending emails.
3. **Single Participation per Edition**: A normalized email address (hashed via domain-separated SHA-256) can register at most once per edition, enforced atomically via `/editions/{year}/emailLocks/{emailHash}`.
4. **Approved Verses Only**: Public visitors can only read verses with `status == 'approved'`. Draft, pending, and rejected verses (including raw Gemini proposals) can never be drawn or read publicly.
5. **Atomic 2-Phase Balanced Draw**: Public updates to `/editions/{year}/drawState/pool` and `/editions/{year}/verses/{verseId}` are strictly coupled via `existsAfter`/`getAfter` to the atomic creation of a brand-new `emailLock` and `participant` document, allowing only a `+1` increment on the assigned verse.
6. **Unguessable Personal Links**: `/personalLinks/{token}` contains no email address, forbids public `list` queries, requires a >=32-char token for `get`, denies access when `revoked == true`, and allows public updates only to increment `downloadCount` by `+1`.
7. **Temporal & Immutability Guarantees**: Server timestamps (`request.time`) are required on `createdAt`/`updatedAt`, and immutable fields (`editionYear`, `emailHash`, `token`, `createdAt`) cannot be altered after creation.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Escalation to SUPER_ADMIN**: Unauthenticated or standard user creates `/admins/{uid}` with `role: "SUPER_ADMIN"`. Expected: `PERMISSION_DENIED`.
2. **Email Spoofing (Unverified Email)**: User with matching admin email string but `email_verified: false` attempts to write `/editions/2026`. Expected: `PERMISSION_DENIED`.
3. **PII Blanket Read**: Non-admin user attempts `get` or `list` on `/editions/2026/participants`. Expected: `PERMISSION_DENIED`.
4. **PersonalLink Scraping**: Anonymous visitor attempts `list` on `/personalLinks`. Expected: `PERMISSION_DENIED`.
5. **Revoked PersonalLink Access**: Visitor attempts `get` on `/personalLinks/{token}` where `revoked == true`. Expected: `PERMISSION_DENIED`.
6. **Shadow Field Injection on Participant**: Registration payload includes unexpected field `isAdmin: true`. Expected: `PERMISSION_DENIED`.
7. **Unapproved Verse Draw**: Registration transaction attempts to assign a verse with `status: "pending"`. Expected: `PERMISSION_DENIED`.
8. **Duplicate Registration Bypass**: Second registration with an already existing `emailHash` lock in edition `2026`. Expected: `PERMISSION_DENIED`.
9. **Pool Manipulation Without Registration**: Public user attempts to increment `drawState/pool` counts without creating a new `emailLock` and `participant` in the same transaction. Expected: `PERMISSION_DENIED`.
10. **Download Count Tampering**: Public user attempts to set `downloadCount` on `personalLinks/{token}` to `9999` or modify `verseText`. Expected: `PERMISSION_DENIED`.
11. **ID Poisoning / Resource Exhaustion**: Write with a 2KB document ID or 50KB `fullName` string. Expected: `PERMISSION_DENIED`.
12. **Client Timestamp Forgery**: Create/update document with a backdated `createdAt` or `updatedAt` instead of `request.time`. Expected: `PERMISSION_DENIED`.
