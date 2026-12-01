import { Timestamp } from 'firebase/firestore';

export type AdminRole = 'SUPER_ADMIN' | 'ADMIN';

export interface AdminUser {
  uid: string;
  email: string;
  displayName: string;
  role: AdminRole;
  active: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy?: string;
  inviteHash?: string;
}

export interface AdminInvite {
  email: string;
  emailHash: string;
  displayName: string;
  role: AdminRole;
  invitedBy: string;
  createdAt: Timestamp;
}

export interface GeneralSettings {
  organizationName: string;
  motto: string;
  officialLogoUrl: string;
  defaultTranslation: string;
  privacyPolicyText: string;
  contactEmail?: string;
  updatedAt: Timestamp;
  updatedBy?: string;
}

export type PosterFormat = '1:1' | '4:5' | '16:9' | 'A4';

export interface PosterZoneConfig {
  x: number; // Percentage 0..100 of canvas width
  y: number; // Percentage 0..100 of canvas height
  maxWidth: number; // Percentage 10..95 of canvas width
  fontSize: number; // Base font size in px relative to canvas height/width
  color: string;
  fontFamily: 'Playfair Display' | 'Cormorant Garamond' | 'Cinzel' | 'Lora' | 'Plus Jakarta Sans';
  align: 'left' | 'center' | 'right';
  fontWeight: '400' | '600' | '700';
  italic?: boolean;
  visible: boolean;
}

export interface PosterLogoZone {
  x: number; // Center X percentage 0..100
  y: number; // Center Y percentage 0..100
  size: number; // Max box percentage of min(width, height)
  visible: boolean;
}

export interface PosterZonesMap {
  logo: PosterLogoZone;
  title: PosterZoneConfig;
  participantName: PosterZoneConfig;
  annualTheme: PosterZoneConfig;
  individualVerse: PosterZoneConfig;
  verseReference: PosterZoneConfig;
  baseVerse: PosterZoneConfig;
  year: PosterZoneConfig;
  motto: PosterZoneConfig;
}

export interface PosterTemplate {
  id: string;
  name: string;
  format: PosterFormat;
  width: number;
  height: number;
  backgroundType: 'preset' | 'image' | 'solid';
  presetStyle?: 'mca_ribbon_classic' | 'mca_ivory_gold' | 'mca_navy_royal' | 'mca_archival_a4';
  backgroundImageUrl?: string;
  backgroundColor: string;
  accentColor: string;
  secondaryColor?: string;
  logoUrl?: string;
  zones: PosterZonesMap;
  isDefault: boolean;
  archived: boolean;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type EditionPublicationStatus = 'draft' | 'in_review' | 'published' | 'closed';

export interface Edition {
  year: string; // e.g. "2026"
  title: string; // e.g. "MON VERSET DE L'ANNÉE 2026"
  theme: string; // e.g. "ANNÉE DE L'INSTALLATION PAR NOTRE HÉRITAGE EN CHRIST"
  baseVerseReference: string; // e.g. "Josué 1:3"
  baseVerseText: string;
  baseVerseTranslation: string;
  spiritualOrientation?: string;
  campaignIntro?: string;
  templateId: string;
  publicationStatus?: EditionPublicationStatus;
  officialPosterUrl?: string;
  officialPosterPath?: string;
  officialPosterName?: string;
  isPublished: boolean;
  isOpen: boolean;
  startDate?: string; // ISO YYYY-MM-DD
  endDate?: string; // ISO YYYY-MM-DD
  createdAt: Timestamp;
  updatedAt: Timestamp;
  createdBy?: string;
}

export interface DrawPool {
  counts: Record<string, number>;
  totalAssigned: number;
  lastEmailHash?: string;
  lastVerseId?: string;
  updatedAt: Timestamp;
}

export type VerseStatus = 'pending' | 'approved' | 'rejected';
export type VerseSource = 'manual' | 'gemini' | 'import';

export interface Verse {
  id: string;
  editionYear: string;
  reference: string;
  text: string;
  translation: string;
  themeRelation?: string;
  status: VerseStatus;
  source: VerseSource;
  assignedCount: number;
  lastAssignedAt?: Timestamp;
  createdAt: Timestamp;
  updatedAt: Timestamp;
  approvedBy?: string;
}

export interface Participant {
  editionYear: string;
  emailHash: string;
  fullName: string;
  email: string;
  emailNormalized: string;
  verseId: string;
  verseReference: string;
  verseText: string;
  verseTranslation: string;
  personalToken: string;
  privacyAccepted: boolean;
  emailStatus?: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PersonalLink {
  token: string;
  editionYear: string;
  participantId: string;
  fullName: string;
  editionTitle: string;
  theme: string;
  baseVerseReference: string;
  baseVerseText: string;
  verseId: string;
  verseReference: string;
  verseText: string;
  verseTranslation: string;
  templateId: string;
  motto: string;
  logoUrl: string;
  revoked: boolean;
  downloadCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DeletionRequest {
  id: string;
  editionYear: string;
  fullName: string;
  email: string;
  emailHash: string;
  reason?: string;
  status: 'pending' | 'completed' | 'rejected';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type VerseVerificationStatus =
  | 'verified_source'
  | 'reference_valid_text_to_verify'
  | 'needs_review';

export interface GeminiVerseProposal {
  book?: string;
  chapter?: string;
  verse?: string;
  reference: string;
  text: string;
  translation: string;
  themeRelation: string;
  verificationStatus?: VerseVerificationStatus;
  verificationNote?: string;
  verifiedSourceName?: string;
}

