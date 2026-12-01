import { Edition, EditionPublicationStatus } from '../types';

export const OFFICIAL_POSTER_ALLOWED_MIME_TYPES = [
  'image/png',
  'image/jpeg',
  'image/jpg',
] as const;

export const OFFICIAL_POSTER_ALLOWED_EXTENSIONS = ['.png', '.jpg', '.jpeg'] as const;

export const OFFICIAL_POSTER_MAX_BYTES = 8 * 1024 * 1024; // 8 Mo

export interface EditionStatusMeta {
  status: EditionPublicationStatus;
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
}

export const EDITION_STATUS_META: Record<EditionPublicationStatus, EditionStatusMeta> = {
  draft: {
    status: 'draft',
    label: 'BROUILLON',
    shortLabel: 'Brouillon',
    description:
      "Édition en préparation. Le lien public n'est pas accessible aux participants.",
    badgeClass: 'bg-stone-100 text-stone-700 border-stone-300',
  },
  in_review: {
    status: 'in_review',
    label: 'EN VALIDATION',
    shortLabel: 'En validation',
    description:
      "Édition en cours de vérification par l'administration. Le tirage public reste désactivé.",
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
  },
  published: {
    status: 'published',
    label: 'PUBLIÉE',
    shortLabel: 'Publiée',
    description:
      'Lien public actif : affiche officielle visible et tirage individuel ouvert aux fidèles.',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
  },
  closed: {
    status: 'closed',
    label: 'CLÔTURÉE',
    shortLabel: 'Clôturée',
    description:
      'Inscriptions terminées : le lien public affiche un message officiel de clôture.',
    badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
  },
};

/**
 * Resolves the authoritative publication status for an edition,
 * with full backward compatibility for existing Firestore documents
 * that only have legacy `isPublished` and `isOpen` booleans.
 */
export function resolveEditionPublicationStatus(
  edition: Pick<Edition, 'publicationStatus' | 'isPublished' | 'isOpen'>
): EditionPublicationStatus {
  if (
    edition.publicationStatus === 'draft' ||
    edition.publicationStatus === 'in_review' ||
    edition.publicationStatus === 'published' ||
    edition.publicationStatus === 'closed'
  ) {
    return edition.publicationStatus;
  }
  if (!edition.isPublished) {
    return 'draft';
  }
  return edition.isOpen ? 'published' : 'closed';
}

/**
 * Converts a 4-state publicationStatus into synchronized legacy Firestore flags
 * (`isPublished`, `isOpen`) so existing queries and rules stay 100% consistent.
 */
export function statusToLegacyFlags(status: EditionPublicationStatus): {
  isPublished: boolean;
  isOpen: boolean;
} {
  switch (status) {
    case 'published':
      return { isPublished: true, isOpen: true };
    case 'closed':
      return { isPublished: true, isOpen: false };
    case 'in_review':
    case 'draft':
    default:
      return { isPublished: false, isOpen: false };
  }
}

export interface OfficialPosterValidationResult {
  valid: boolean;
  error?: string;
}

/**
 * Validates that an uploaded edition official poster strictly matches
 * PNG, JPG, or JPEG format and stays within the allowed size limit.
 */
export function validateOfficialPosterFile(file: {
  name: string;
  type: string;
  size: number;
}): OfficialPosterValidationResult {
  const lowerName = (file.name || '').trim().toLowerCase();
  const hasValidExt = OFFICIAL_POSTER_ALLOWED_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  const normalizedType = (file.type || '').trim().toLowerCase();
  const hasValidMime = (OFFICIAL_POSTER_ALLOWED_MIME_TYPES as readonly string[]).includes(
    normalizedType
  );

  if (!hasValidExt || !hasValidMime) {
    return {
      valid: false,
      error:
        'Format non autorisé. Seuls les fichiers image PNG, JPG et JPEG sont acceptés pour l’affiche officielle.',
    };
  }

  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      valid: false,
      error: 'Le fichier sélectionné est vide ou invalide.',
    };
  }

  if (file.size > OFFICIAL_POSTER_MAX_BYTES) {
    return {
      valid: false,
      error: 'L’affiche officielle dépasse la taille maximale autorisée (8 Mo).',
    };
  }

  return { valid: true };
}

export interface EditionReadinessReport {
  canPublish: boolean;
  checks: {
    hasTheme: boolean;
    hasBaseVerseRef: boolean;
    hasBaseVerseText: boolean;
    hasApprovedVerses: boolean;
    hasOfficialPoster: boolean;
  };
  approvedVersesCount: number;
  missingRequired: string[];
  recommendations: string[];
}

/**
 * Evaluates whether an edition is ready to be published publicly.
 * Theme, base verse, and at least one approved complementary verse are required.
 * The official poster is recommended but non-blocking.
 */
export function checkEditionPublicationReadiness(
  edition: Pick<Edition, 'theme' | 'baseVerseReference' | 'baseVerseText' | 'officialPosterUrl'>,
  approvedVersesCount: number
): EditionReadinessReport {
  const hasTheme = Boolean(edition.theme && edition.theme.trim().length >= 3);
  const hasBaseVerseRef = Boolean(
    edition.baseVerseReference && edition.baseVerseReference.trim().length >= 3
  );
  const hasBaseVerseText = Boolean(
    edition.baseVerseText && edition.baseVerseText.trim().length >= 5
  );
  const hasApprovedVerses = approvedVersesCount >= 1;
  const hasOfficialPoster = Boolean(
    edition.officialPosterUrl && edition.officialPosterUrl.trim().length > 0
  );

  const missingRequired: string[] = [];
  if (!hasTheme) missingRequired.push("Définir le thème annuel de l'édition");
  if (!hasBaseVerseRef || !hasBaseVerseText) {
    missingRequired.push('Renseigner la référence et le texte exact du verset de base');
  }
  if (!hasApprovedVerses) {
    missingRequired.push(
      'Approuver au moins un verset complémentaire dans la bibliothèque de cette édition'
    );
  }

  const recommendations: string[] = [];
  if (!hasOfficialPoster) {
    recommendations.push(
      "Affiche officielle recommandée : sans affiche importée, un en-tête institutionnel avec le logo officiel MCA et le thème sera affiché."
    );
  }

  return {
    canPublish: missingRequired.length === 0,
    checks: {
      hasTheme,
      hasBaseVerseRef,
      hasBaseVerseText,
      hasApprovedVerses,
      hasOfficialPoster,
    },
    approvedVersesCount,
    missingRequired,
    recommendations,
  };
}

export function getStandaloneReceivePath(year: string): string {
  return `/recevoir/${year}`;
}

export function getStandaloneReceiveUrl(year: string, origin?: string): string {
  const base =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/recevoir/${year}`;
}

export function getStandaloneResultPath(year: string, token: string): string {
  return `/recevoir/${year}/resultat/${token}`;
}

export function getStandaloneResultUrl(
  year: string,
  token: string,
  origin?: string
): string {
  const base =
    origin ?? (typeof window !== 'undefined' ? window.location.origin : '');
  return `${base}/recevoir/${year}/resultat/${token}`;
}

export function isEditionOutsideDateWindow(
  edition: Pick<Edition, 'startDate' | 'endDate'>,
  referenceDateIso?: string
): { outside: boolean; reason?: 'before_start' | 'after_end' } {
  const today = referenceDateIso || new Date().toISOString().slice(0, 10);
  if (edition.startDate && today < edition.startDate) {
    return { outside: true, reason: 'before_start' };
  }
  if (edition.endDate && today > edition.endDate) {
    return { outside: true, reason: 'after_end' };
  }
  return { outside: false };
}
