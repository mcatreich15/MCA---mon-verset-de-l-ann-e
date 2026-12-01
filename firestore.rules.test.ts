/**
 * Security Rules Verification Matrix (Phase 0 TDD)
 * Defines the 12 adversarial payloads ("Dirty Dozen") expected to fail with PERMISSION_DENIED
 * against firestore.rules.
 */

export interface AdversarialCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email?: string; email_verified?: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: AdversarialCase[] = [
  {
    id: 1,
    name: 'Self-Escalation to SUPER_ADMIN',
    operation: 'create',
    path: 'admins/attacker_uid',
    auth: { uid: 'attacker_uid', email: 'attacker@example.com', email_verified: true },
    payload: {
      uid: 'attacker_uid',
      email: 'attacker@example.com',
      displayName: 'Attacker',
      role: 'SUPER_ADMIN',
      active: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Email Spoofing (Unverified Email)',
    operation: 'create',
    path: 'editions/2026',
    auth: { uid: 'spoof_uid', email: 'seahudson12@gmail.com', email_verified: false },
    payload: { year: '2026', title: 'Hijacked' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'PII Blanket Read on Participants',
    operation: 'list',
    path: 'editions/2026/participants',
    auth: { uid: 'regular_user', email: 'member@example.com', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'PersonalLink Collection Scraping',
    operation: 'list',
    path: 'personalLinks',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Revoked PersonalLink Read',
    operation: 'get',
    path: 'personalLinks/revoked_token_123456789012345678901234',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection on Participant',
    operation: 'create',
    path: 'editions/2026/participants/' + 'a'.repeat(64),
    auth: null,
    payload: {
      editionYear: '2026',
      emailHash: 'a'.repeat(64),
      fullName: 'Jean Dupont',
      email: 'jean@example.com',
      emailNormalized: 'jean@example.com',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Unapproved Verse Read/Draw',
    operation: 'get',
    path: 'editions/2026/verses/pending_verse_01',
    auth: null,
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Duplicate Registration Bypass',
    operation: 'create',
    path: 'editions/2026/emailLocks/' + 'b'.repeat(64),
    auth: null,
    payload: { editionYear: '2026' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Pool Count Manipulation Without Atomic Lock',
    operation: 'update',
    path: 'editions/2026/drawState/pool',
    auth: null,
    payload: { counts: { v1: 99 }, totalAssigned: 99 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Download Count Tampering & Verse Mutation',
    operation: 'update',
    path: 'personalLinks/valid_token_12345678901234567890123456',
    auth: null,
    payload: { downloadCount: 9999, verseText: 'Altered verse' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'ID Poisoning / Oversized Payload',
    operation: 'create',
    path: 'deletionRequests/' + 'x'.repeat(200),
    auth: null,
    payload: { fullName: 'A'.repeat(5000) },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: 'deletionRequests/req_forge_ts',
    auth: null,
    payload: {
      editionYear: '2026',
      fullName: 'Test User',
      email: 'test@example.com',
      emailHash: 'c'.repeat(64),
      reason: 'Delete',
      status: 'pending',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
  },
];
