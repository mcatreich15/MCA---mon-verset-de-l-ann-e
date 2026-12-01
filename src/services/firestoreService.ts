import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { signInWithPopup, signOut } from 'firebase/auth';
import { deleteObject, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import {
  BUILT_IN_TEMPLATES,
  DEFAULT_PRIVACY_POLICY_FR,
  INITIAL_EDITION_2026,
  MCA_MOTTO,
  MCA_ORGANIZATION_NAME,
  OFFICIAL_MCA_LOGO_URL,
} from '../constants/mca';
import {
  generateDocId,
  generateSecureToken,
  hashEmailForEdition,
  hashEmailGlobal,
  hashRecoveryCredentials,
  isValidEmailFormat,
  isValidRecoveryCode,
  normalizeEmail,
  pickRandomSecure,
} from '../lib/crypto';
import {
  resolveEditionPublicationStatus,
  statusToLegacyFlags,
  validateOfficialPosterFile,
} from '../lib/editionHelpers';
import { auth, db, googleProvider, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import {
  AdminInvite,
  AdminRole,
  AdminUser,
  DeletionRequest,
  DrawPool,
  Edition,
  EditionPublicationStatus,
  GeneralSettings,
  Participant,
  PersonalLink,
  PosterTemplate,
  Verse,
  VerseSource,
  VerseStatus,
} from '../types';

export class AlreadyRegisteredError extends Error {
  year: string;

  constructor(year: string) {
    super(
      'Vous avez déjà reçu votre verset pour cette édition. Vous pouvez retrouver votre résultat ci-dessous.'
    );
    this.name = 'AlreadyRegisteredError';
    this.year = year;
  }
}

export class EditionClosedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EditionClosedError';
  }
}

// ---------- GENERAL SETTINGS ----------

export async function getGeneralSettings(): Promise<GeneralSettings> {
  const path = 'settings/general';
  try {
    const snap = await getDoc(doc(db, 'settings', 'general'));
    if (snap.exists()) {
      return snap.data() as GeneralSettings;
    }
    return {
      organizationName: MCA_ORGANIZATION_NAME,
      motto: MCA_MOTTO,
      officialLogoUrl: OFFICIAL_MCA_LOGO_URL,
      defaultTranslation: 'Louis Segond 1910 (LSG)',
      privacyPolicyText: DEFAULT_PRIVACY_POLICY_FR,
      contactEmail: '',
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveGeneralSettings(
  data: Omit<GeneralSettings, 'updatedAt'>,
  adminUid: string
): Promise<void> {
  const path = 'settings/general';
  try {
    await setDoc(doc(db, 'settings', 'general'), {
      organizationName: data.organizationName.trim().slice(0, 160),
      motto: data.motto.trim().slice(0, 200),
      officialLogoUrl: data.officialLogoUrl.trim().slice(0, 2048),
      defaultTranslation: data.defaultTranslation.trim().slice(0, 80),
      privacyPolicyText: data.privacyPolicyText.trim().slice(0, 10000),
      contactEmail: (data.contactEmail || '').trim().slice(0, 254),
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- STORAGE UPLOADS (Logo replacement / Template backgrounds) ----------

export async function uploadGraphicAsset(
  file: File,
  folder: 'logos' | 'templates'
): Promise<string> {
  const allowedTypes = ['image/png', 'image/jpeg', 'image/webp'];
  if (!allowedTypes.includes(file.type)) {
    throw new Error('Format non pris en charge. Utilisez un fichier PNG ou JPEG.');
  }
  if (file.size > 6 * 1024 * 1024) {
    throw new Error('Fichier trop volumineux (maximum 6 Mo).');
  }
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storageRef = ref(storage, `mca/${folder}/${Date.now()}_${safeName}`);
  await uploadBytes(storageRef, file, { contentType: file.type });
  return getDownloadURL(storageRef);
}

export async function uploadEditionOfficialPoster(
  year: string,
  file: File
): Promise<{ url: string; path: string; fileName: string }> {
  const cleanYear = year.trim();
  if (!/^[0-9]{4}$/.test(cleanYear)) {
    throw new Error("Année d'édition invalide pour l'importation de l'affiche officielle.");
  }

  const validation = validateOfficialPosterFile(file);
  if (!validation.valid) {
    throw new Error(validation.error || 'Format ou taille de fichier non valide.');
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  const storagePath = `mca/editions/${cleanYear}/official-poster/${Date.now()}_${safeName}`;
  const storageRef = ref(storage, storagePath);
  await uploadBytes(storageRef, file, {
    contentType: file.type || 'image/jpeg',
    customMetadata: {
      editionYear: cleanYear,
      assetRole: 'official_edition_poster',
    },
  });
  const url = await getDownloadURL(storageRef);
  return {
    url,
    path: storagePath,
    fileName: file.name.trim().slice(0, 160),
  };
}

export async function deleteEditionOfficialPosterFile(storagePath?: string): Promise<void> {
  if (!storagePath || !storagePath.startsWith('mca/editions/')) return;
  try {
    await deleteObject(ref(storage, storagePath));
  } catch (error) {
    const code = (error as { code?: string })?.code || '';
    if (code !== 'storage/object-not-found') {
      console.warn('Suppression du fichier Storage ignorée :', error);
    }
  }
}

// ---------- PLATFORM BOOTSTRAP (Non-destructive) ----------

export async function ensureInitialPlatformSetup(adminUid: string): Promise<{
  createdSettings: boolean;
  createdTemplates: number;
  createdEdition2026: boolean;
}> {
  let createdSettings = false;
  let createdTemplates = 0;
  let createdEdition2026 = false;

  // 1. Settings
  const settingsRef = doc(db, 'settings', 'general');
  const settingsSnap = await getDoc(settingsRef);
  if (!settingsSnap.exists()) {
    await setDoc(settingsRef, {
      organizationName: MCA_ORGANIZATION_NAME,
      motto: MCA_MOTTO,
      officialLogoUrl: OFFICIAL_MCA_LOGO_URL,
      defaultTranslation: 'Louis Segond 1910 (LSG)',
      privacyPolicyText: DEFAULT_PRIVACY_POLICY_FR,
      contactEmail: '',
      updatedBy: adminUid,
      updatedAt: serverTimestamp(),
    });
    createdSettings = true;
  }

  // 2. Built-in templates (only create missing IDs)
  for (const tpl of BUILT_IN_TEMPLATES) {
    const tplRef = doc(db, 'templates', tpl.id);
    const tplSnap = await getDoc(tplRef);
    if (!tplSnap.exists()) {
      await setDoc(tplRef, {
        ...tpl,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdTemplates++;
    }
  }

  // 3. Initial Edition 2026 (Josué 1:3 — never overwrites if already exists)
  const ed2026Ref = doc(db, 'editions', '2026');
  const ed2026Snap = await getDoc(ed2026Ref);
  if (!ed2026Snap.exists()) {
    const batch = writeBatch(db);
    batch.set(ed2026Ref, {
      ...INITIAL_EDITION_2026,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'editions', '2026', 'drawState', 'pool'), {
      counts: {},
      totalAssigned: 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    createdEdition2026 = true;
  }

  return { createdSettings, createdTemplates, createdEdition2026 };
}

// ---------- TEMPLATES ----------

export async function listTemplates(includeArchived = false): Promise<PosterTemplate[]> {
  const path = 'templates';
  try {
    const q = includeArchived
      ? query(collection(db, 'templates'))
      : query(collection(db, 'templates'), where('archived', '==', false));
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as PosterTemplate);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getTemplateById(templateId: string): Promise<PosterTemplate | null> {
  const path = `templates/${templateId}`;
  try {
    const snap = await getDoc(doc(db, 'templates', templateId));
    if (snap.exists()) return snap.data() as PosterTemplate;
    // Fallback to matching built-in spec if not yet seeded in Firestore
    const builtIn = BUILT_IN_TEMPLATES.find((t) => t.id === templateId) || BUILT_IN_TEMPLATES[0];
    return {
      ...builtIn,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function savePosterTemplate(
  template: Omit<PosterTemplate, 'createdAt' | 'updatedAt'>,
  isNew: boolean
): Promise<void> {
  const path = `templates/${template.id}`;
  try {
    const refDoc = doc(db, 'templates', template.id);
    const cleanPayload: Record<string, unknown> = {
      id: template.id,
      name: template.name.trim().slice(0, 120),
      format: template.format,
      width: Math.round(template.width),
      height: Math.round(template.height),
      backgroundType: template.backgroundType,
      backgroundColor: template.backgroundColor.slice(0, 32),
      accentColor: template.accentColor.slice(0, 32),
      zones: template.zones,
      isDefault: Boolean(template.isDefault),
      archived: Boolean(template.archived),
      updatedAt: serverTimestamp(),
    };
    if (template.presetStyle) cleanPayload.presetStyle = template.presetStyle;
    if (template.backgroundImageUrl) cleanPayload.backgroundImageUrl = template.backgroundImageUrl;
    if (template.secondaryColor) cleanPayload.secondaryColor = template.secondaryColor;
    if (template.logoUrl) cleanPayload.logoUrl = template.logoUrl;

    if (isNew) {
      cleanPayload.createdAt = serverTimestamp();
      await setDoc(refDoc, cleanPayload);
    } else {
      const existingSnap = await getDoc(refDoc);
      if (!existingSnap.exists()) {
        cleanPayload.createdAt = serverTimestamp();
        await setDoc(refDoc, cleanPayload);
      } else {
        await updateDoc(refDoc, cleanPayload);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- EDITIONS ----------

export async function listPublishedEditions(): Promise<Edition[]> {
  const path = 'editions';
  try {
    const q = query(collection(db, 'editions'), where('isPublished', '==', true));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => d.data() as Edition)
      .sort((a, b) => Number(b.year) - Number(a.year));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllEditions(): Promise<Edition[]> {
  const path = 'editions';
  try {
    const snap = await getDocs(collection(db, 'editions'));
    return snap.docs
      .map((d) => d.data() as Edition)
      .sort((a, b) => Number(b.year) - Number(a.year));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getEdition(year: string): Promise<Edition | null> {
  const path = `editions/${year}`;
  try {
    const snap = await getDoc(doc(db, 'editions', year));
    return snap.exists() ? (snap.data() as Edition) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createEdition(
  edition: Omit<Edition, 'createdAt' | 'updatedAt'>,
  adminUid: string
): Promise<void> {
  const year = edition.year.trim();
  if (!/^[0-9]{4}$/.test(year)) {
    throw new Error("L'année doit comporter exactement 4 chiffres (ex: 2027).");
  }
  const edRef = doc(db, 'editions', year);
  const existing = await getDoc(edRef);
  if (existing.exists()) {
    throw new Error(
      `L'édition ${year} existe déjà. Aucune donnée existante ne peut être écrasée lors de la création.`
    );
  }

  const path = `editions/${year}`;
  try {
    const publicationStatus: EditionPublicationStatus = edition.publicationStatus || 'draft';
    const syncedFlags = statusToLegacyFlags(publicationStatus);
    const batch = writeBatch(db);
    batch.set(edRef, {
      year,
      title: edition.title.trim().slice(0, 160),
      theme: edition.theme.trim().slice(0, 260),
      baseVerseReference: edition.baseVerseReference.trim().slice(0, 100),
      baseVerseText: edition.baseVerseText.trim().slice(0, 1500),
      baseVerseTranslation: edition.baseVerseTranslation.trim().slice(0, 80),
      spiritualOrientation: (edition.spiritualOrientation || '').trim().slice(0, 4000),
      campaignIntro: (edition.campaignIntro || '').trim().slice(0, 2000),
      templateId: edition.templateId.trim(),
      publicationStatus,
      // Strict per-year isolation: a newly created edition NEVER inherits any poster from a previous year
      officialPosterUrl: '',
      officialPosterPath: '',
      officialPosterName: '',
      isPublished: syncedFlags.isPublished,
      isOpen: syncedFlags.isOpen,
      startDate: (edition.startDate || '').trim().slice(0, 32),
      endDate: (edition.endDate || '').trim().slice(0, 32),
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'editions', year, 'drawState', 'pool'), {
      counts: {},
      totalAssigned: 0,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEdition(
  year: string,
  updates: Partial<Omit<Edition, 'year' | 'createdAt' | 'updatedAt' | 'createdBy'>>
): Promise<void> {
  const path = `editions/${year}`;
  try {
    const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.title !== undefined) clean.title = updates.title.trim().slice(0, 160);
    if (updates.theme !== undefined) clean.theme = updates.theme.trim().slice(0, 260);
    if (updates.baseVerseReference !== undefined)
      clean.baseVerseReference = updates.baseVerseReference.trim().slice(0, 100);
    if (updates.baseVerseText !== undefined)
      clean.baseVerseText = updates.baseVerseText.trim().slice(0, 1500);
    if (updates.baseVerseTranslation !== undefined)
      clean.baseVerseTranslation = updates.baseVerseTranslation.trim().slice(0, 80);
    if (updates.spiritualOrientation !== undefined)
      clean.spiritualOrientation = updates.spiritualOrientation.trim().slice(0, 4000);
    if (updates.campaignIntro !== undefined)
      clean.campaignIntro = updates.campaignIntro.trim().slice(0, 2000);
    if (updates.templateId !== undefined) clean.templateId = updates.templateId.trim();
    if (updates.officialPosterUrl !== undefined)
      clean.officialPosterUrl = updates.officialPosterUrl.trim().slice(0, 2048);
    if (updates.officialPosterPath !== undefined)
      clean.officialPosterPath = updates.officialPosterPath.trim().slice(0, 512);
    if (updates.officialPosterName !== undefined)
      clean.officialPosterName = updates.officialPosterName.trim().slice(0, 160);
    if (updates.publicationStatus !== undefined) {
      const synced = statusToLegacyFlags(updates.publicationStatus);
      clean.publicationStatus = updates.publicationStatus;
      clean.isPublished = synced.isPublished;
      clean.isOpen = synced.isOpen;
    } else {
      if (updates.isPublished !== undefined) clean.isPublished = Boolean(updates.isPublished);
      if (updates.isOpen !== undefined) clean.isOpen = Boolean(updates.isOpen);
    }
    if (updates.startDate !== undefined) clean.startDate = updates.startDate.trim().slice(0, 32);
    if (updates.endDate !== undefined) clean.endDate = updates.endDate.trim().slice(0, 32);

    await updateDoc(doc(db, 'editions', year), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- VERSES & POOL SYNCHRONIZATION ----------

export async function listVerses(year: string, onlyApproved = false): Promise<Verse[]> {
  const path = `editions/${year}/verses`;
  try {
    const colRef = collection(db, 'editions', year, 'verses');
    const q = onlyApproved ? query(colRef, where('status', '==', 'approved')) : query(colRef);
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Verse, 'id'>) }))
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getDrawPool(year: string): Promise<DrawPool | null> {
  const path = `editions/${year}/drawState/pool`;
  try {
    const snap = await getDoc(doc(db, 'editions', year, 'drawState', 'pool'));
    return snap.exists() ? (snap.data() as DrawPool) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function addVersesBatch(
  year: string,
  items: Array<{
    reference: string;
    text: string;
    translation: string;
    themeRelation?: string;
    source: VerseSource;
    status?: VerseStatus;
  }>,
  adminUid?: string
): Promise<string[]> {
  const path = `editions/${year}/verses`;
  try {
    const createdIds: string[] = [];
    const approvedEntries: Array<{ id: string }> = [];

    // Firestore batches hold up to 500 operations; chunk safely at 200
    for (let i = 0; i < items.length; i += 200) {
      const chunk = items.slice(i, i + 200);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const id = generateDocId('v');
        // Default to 'pending' so AI proposals are never auto-approved;
        // explicit 'approved' is only passed when an admin clicks Approuver.
        const finalStatus: VerseStatus =
          item.status === 'approved' || item.status === 'rejected' || item.status === 'pending'
            ? item.status
            : 'pending';
        const payload: Record<string, unknown> = {
          editionYear: year,
          reference: item.reference.trim().slice(0, 120),
          text: item.text.trim().replace(/^«\s*|\s*»$/g, '').slice(0, 1800),
          translation: item.translation.trim().slice(0, 80),
          themeRelation: (item.themeRelation || '').trim().slice(0, 1000),
          status: finalStatus,
          source: item.source,
          assignedCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (finalStatus === 'approved' && adminUid) {
          payload.approvedBy = adminUid;
          approvedEntries.push({ id });
        }
        batch.set(doc(db, 'editions', year, 'verses', id), payload);
        createdIds.push(id);
      }
      await batch.commit();
    }

    if (approvedEntries.length > 0) {
      await runTransaction(db, async (tx) => {
        const poolRef = doc(db, 'editions', year, 'drawState', 'pool');
        const poolSnap = await tx.get(poolRef);
        const counts = poolSnap.exists() ? { ...(poolSnap.data().counts || {}) } : {};
        const totalAssigned = poolSnap.exists() ? Number(poolSnap.data().totalAssigned || 0) : 0;
        for (const entry of approvedEntries) {
          counts[entry.id] = 0;
        }
        if (poolSnap.exists()) {
          tx.update(poolRef, {
            counts,
            totalAssigned,
            updatedAt: serverTimestamp(),
          });
        } else {
          tx.set(poolRef, {
            counts,
            totalAssigned,
            updatedAt: serverTimestamp(),
          });
        }
      });
    }

    return createdIds;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateVerseAndSyncPool(
  year: string,
  verseId: string,
  updates: {
    reference?: string;
    text?: string;
    translation?: string;
    themeRelation?: string;
    status?: VerseStatus;
  },
  adminUid: string
): Promise<void> {
  const path = `editions/${year}/verses/${verseId}`;
  try {
    await runTransaction(db, async (tx) => {
      const verseRef = doc(db, 'editions', year, 'verses', verseId);
      const poolRef = doc(db, 'editions', year, 'drawState', 'pool');

      const [verseSnap, poolSnap] = await Promise.all([tx.get(verseRef), tx.get(poolRef)]);
      if (!verseSnap.exists()) {
        throw new Error('Verset introuvable.');
      }
      const existing = verseSnap.data() as Omit<Verse, 'id'>;
      const nextStatus = updates.status ?? existing.status;

      const verseUpdate: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };
      if (updates.reference !== undefined)
        verseUpdate.reference = updates.reference.trim().slice(0, 120);
      if (updates.text !== undefined)
        verseUpdate.text = updates.text.trim().replace(/^«\s*|\s*»$/g, '').slice(0, 1800);
      if (updates.translation !== undefined)
        verseUpdate.translation = updates.translation.trim().slice(0, 80);
      if (updates.themeRelation !== undefined)
        verseUpdate.themeRelation = updates.themeRelation.trim().slice(0, 1000);
      if (updates.status !== undefined) {
        verseUpdate.status = nextStatus;
        if (nextStatus === 'approved') {
          verseUpdate.approvedBy = adminUid;
        }
      }

      tx.update(verseRef, verseUpdate);

      // Sync drawState/pool whenever status changes or pool is missing
      const currentPool: DrawPool = poolSnap.exists()
        ? (poolSnap.data() as DrawPool)
        : { counts: {}, totalAssigned: 0, updatedAt: Timestamp.now() };
      const counts = { ...(currentPool.counts || {}) };

      if (nextStatus === 'approved') {
        if (counts[verseId] === undefined) {
          counts[verseId] = existing.assignedCount || 0;
        }
      } else {
        delete counts[verseId];
      }

      if (poolSnap.exists()) {
        tx.update(poolRef, {
          counts,
          totalAssigned: currentPool.totalAssigned || 0,
          updatedAt: serverTimestamp(),
        });
      } else {
        tx.set(poolRef, {
          counts,
          totalAssigned: currentPool.totalAssigned || 0,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteVerseAndSyncPool(year: string, verseId: string): Promise<void> {
  const path = `editions/${year}/verses/${verseId}`;
  try {
    await runTransaction(db, async (tx) => {
      const verseRef = doc(db, 'editions', year, 'verses', verseId);
      const poolRef = doc(db, 'editions', year, 'drawState', 'pool');
      const poolSnap = await tx.get(poolRef);

      tx.delete(verseRef);

      if (poolSnap.exists()) {
        const poolData = poolSnap.data() as DrawPool;
        if (poolData.counts && verseId in poolData.counts) {
          tx.update(poolRef, {
            [`counts.${verseId}`]: deleteField(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- ATOMIC 2-PHASE BALANCED VERSE DRAW (CORE REQUIREMENT #5) ----------

export interface ParticipationResult {
  personalLink: PersonalLink;
  participantId: string;
  emailNormalized: string;
}

function checkEditionDateWindow(edition: Edition): string | null {
  const today = new Date().toISOString().slice(0, 10);
  if (edition.startDate && today < edition.startDate) {
    return `La campagne ${edition.year} ouvrira le ${edition.startDate}.`;
  }
  if (edition.endDate && today > edition.endDate) {
    return `La période de participation pour l'édition ${edition.year} est clôturée depuis le ${edition.endDate}.`;
  }
  return null;
}

export async function participateInEdition(params: {
  year: string;
  fullName: string;
  email: string;
  privacyAccepted: boolean;
  recoveryCode?: string;
}): Promise<ParticipationResult> {
  const { year, privacyAccepted } = params;
  const cleanName = params.fullName.trim();
  const cleanEmail = params.email.trim();
  const emailNormalized = normalizeEmail(cleanEmail);
  const rawRecoveryCode = (params.recoveryCode || '').trim();

  if (cleanName.length < 2 || cleanName.length > 140) {
    throw new Error('Veuillez saisir votre nom et prénoms (2 à 140 caractères).');
  }
  if (!isValidEmailFormat(emailNormalized)) {
    throw new Error('Veuillez saisir une adresse e-mail valide.');
  }
  if (!privacyAccepted) {
    throw new Error('Vous devez accepter la politique de confidentialité pour participer.');
  }
  if (rawRecoveryCode.length > 0 && !isValidRecoveryCode(rawRecoveryCode)) {
    throw new Error(
      'Votre code personnel de récupération doit contenir entre 4 et 24 caractères.'
    );
  }

  const emailHash = await hashEmailForEdition(year, emailNormalized);
  const recoveryHash =
    rawRecoveryCode.length > 0
      ? await hashRecoveryCredentials(year, emailNormalized, rawRecoveryCode)
      : null;
  const personalToken = generateSecureToken(24);

  const editionRef = doc(db, 'editions', year);
  const poolRef = doc(db, 'editions', year, 'drawState', 'pool');
  const lockRef = doc(db, 'editions', year, 'emailLocks', emailHash);
  const recoveryRef = recoveryHash
    ? doc(db, 'editions', year, 'recoveryByCode', recoveryHash)
    : null;
  const participantRef = doc(db, 'editions', year, 'participants', emailHash);
  const personalLinkRef = doc(db, 'personalLinks', personalToken);
  const settingsRef = doc(db, 'settings', 'general');

  const path = `editions/${year}/participants/${emailHash}`;

  try {
    const result = await runTransaction(db, async (tx) => {
      // 1. Read authoritative state inside the Firestore transaction
      const [editionSnap, lockSnap, poolSnap, settingsSnap] = await Promise.all([
        tx.get(editionRef),
        tx.get(lockRef),
        tx.get(poolRef),
        tx.get(settingsRef),
      ]);

      if (!editionSnap.exists()) {
        throw new EditionClosedError(`L'édition ${year} est introuvable.`);
      }
      const edition = editionSnap.data() as Edition;
      const pubStatus = resolveEditionPublicationStatus(edition);
      if (pubStatus === 'draft' || pubStatus === 'in_review') {
        throw new EditionClosedError(
          `L'édition ${year} n'est pas encore publiée par l'administration de la Mission de Christ en Action.`
        );
      }
      if (pubStatus === 'closed' || !edition.isPublished || !edition.isOpen) {
        throw new EditionClosedError(
          `Les inscriptions pour l'édition ${year} sont désormais clôturées.`
        );
      }
      const windowError = checkEditionDateWindow(edition);
      if (windowError) {
        throw new EditionClosedError(windowError);
      }

      // 2. Duplicate prevention per edition
      if (lockSnap.exists()) {
        throw new AlreadyRegisteredError(year);
      }

      // 3. 2-Phase Balanced Draw Algorithm
      if (!poolSnap.exists()) {
        throw new Error(
          `La bibliothèque des versets approuvés pour l'édition ${year} n'est pas encore initialisée.`
        );
      }
      const pool = poolSnap.data() as DrawPool;
      const entries = Object.entries(pool.counts || {});
      if (entries.length === 0) {
        throw new Error(
          `Aucun verset biblique approuvé n'est encore disponible pour le tirage de l'édition ${year}.`
        );
      }

      // PHASE 1: Verses that have never been assigned (count === 0)
      const unassigned = entries.filter(([, count]) => count === 0).map(([id]) => id);

      let selectedVerseId: string;
      if (unassigned.length > 0) {
        selectedVerseId = pickRandomSecure(unassigned);
      } else {
        // PHASE 2: Balanced distribution among verses with the minimum assignment count
        const minCount = Math.min(...entries.map(([, count]) => count));
        const leastAssigned = entries
          .filter(([, count]) => count === minCount)
          .map(([id]) => id);
        selectedVerseId = pickRandomSecure(leastAssigned);
      }

      // 4. Read the chosen verse inside the transaction
      const verseRef = doc(db, 'editions', year, 'verses', selectedVerseId);
      const verseSnap = await tx.get(verseRef);
      if (!verseSnap.exists()) {
        throw new Error('Le verset sélectionné est introuvable. Veuillez réessayer.');
      }
      const verse = verseSnap.data() as Omit<Verse, 'id'>;
      if (verse.status !== 'approved') {
        throw new Error("Ce verset n'est plus approuvé. Veuillez réessayer.");
      }

      const nextCount = Number(pool.counts[selectedVerseId] || 0) + 1;
      const nextCounts = { ...pool.counts, [selectedVerseId]: nextCount };

      const settings = settingsSnap.exists() ? (settingsSnap.data() as GeneralSettings) : null;
      const motto = settings?.motto || MCA_MOTTO;
      const logoUrl = settings?.officialLogoUrl || OFFICIAL_MCA_LOGO_URL;

      // 5. Atomic 5-document write inside the transaction
      tx.update(poolRef, {
        counts: nextCounts,
        totalAssigned: Number(pool.totalAssigned || 0) + 1,
        lastEmailHash: emailHash,
        lastVerseId: selectedVerseId,
        updatedAt: serverTimestamp(),
      });

      tx.update(verseRef, {
        assignedCount: nextCount,
        lastAssignedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      tx.set(lockRef, {
        editionYear: year,
        createdAt: serverTimestamp(),
      });

      tx.set(participantRef, {
        editionYear: year,
        emailHash,
        fullName: cleanName,
        email: cleanEmail,
        emailNormalized,
        verseId: selectedVerseId,
        verseReference: verse.reference,
        verseText: verse.text,
        verseTranslation: verse.translation,
        personalToken,
        privacyAccepted: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const personalLinkData = {
        token: personalToken,
        editionYear: year,
        participantId: emailHash,
        fullName: cleanName,
        editionTitle: edition.title,
        theme: edition.theme,
        baseVerseReference: edition.baseVerseReference,
        baseVerseText: edition.baseVerseText,
        verseId: selectedVerseId,
        verseReference: verse.reference,
        verseText: verse.text,
        verseTranslation: verse.translation,
        templateId: edition.templateId,
        motto,
        logoUrl,
        revoked: false,
        downloadCount: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      tx.set(personalLinkRef, personalLinkData);

      // Optional PII-free cryptographic recovery index (never stores email or plaintext code)
      if (recoveryRef) {
        tx.set(recoveryRef, {
          editionYear: year,
          personalToken,
          createdAt: serverTimestamp(),
        });
      }

      return {
        personalLink: {
          ...personalLinkData,
          createdAt: Timestamp.now(),
          updatedAt: Timestamp.now(),
        } as PersonalLink,
        participantId: emailHash,
        emailNormalized,
      };
    });

    return result;
  } catch (error) {
    if (error instanceof AlreadyRegisteredError || error instanceof EditionClosedError) {
      throw error;
    }
    if (
      error instanceof Error &&
      (error.message.includes('Aucun verset') ||
        error.message.includes('bibliothèque') ||
        error.message.includes('introuvable'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ---------- SECURE READ-ONLY VERSE RECOVERY (« REVOIR MON VERSET ») ----------
// NEVER assigns a new verse, NEVER modifies drawState/pool, NEVER exposes other participants, NEVER sends email.

export async function checkEmailAlreadyParticipated(
  year: string,
  email: string
): Promise<boolean> {
  const emailNormalized = normalizeEmail(email);
  if (!/^[0-9]{4}$/.test(year.trim()) || !isValidEmailFormat(emailNormalized)) {
    return false;
  }
  const emailHash = await hashEmailForEdition(year.trim(), emailNormalized);
  const snap = await getDoc(doc(db, 'editions', year.trim(), 'emailLocks', emailHash));
  return snap.exists();
}

export async function recoverPersonalLinkWithCode(
  year: string,
  email: string,
  recoveryCode: string
): Promise<PersonalLink> {
  const cleanYear = year.trim();
  const emailNormalized = normalizeEmail(email);
  if (!isValidEmailFormat(emailNormalized)) {
    throw new Error('Veuillez saisir votre adresse e-mail utilisée lors de votre inscription.');
  }
  if (!isValidRecoveryCode(recoveryCode)) {
    throw new Error(
      'Veuillez saisir votre code personnel de récupération (4 à 24 caractères).'
    );
  }

  const recoveryHash = await hashRecoveryCredentials(cleanYear, emailNormalized, recoveryCode);
  const recoverySnap = await getDoc(
    doc(db, 'editions', cleanYear, 'recoveryByCode', recoveryHash)
  );
  if (!recoverySnap.exists()) {
    throw new Error(
      "Code personnel incorrect ou non défini lors de votre première inscription. Vérifiez votre code ou utilisez la confirmation d'identité avec Google ci-dessous."
    );
  }

  const { personalToken } = recoverySnap.data() as { personalToken?: string };
  if (!personalToken) {
    throw new Error(
      "Impossible de retrouver votre lien personnel. Contactez l'administration de la MCA."
    );
  }

  const personalLink = await getPersonalLink(personalToken);
  if (!personalLink) {
    throw new Error(
      "Votre lien personnel a été révoqué ou n'est plus disponible. Contactez l'administration de la MCA."
    );
  }
  return personalLink;
}

export async function recoverPersonalLinkWithGoogle(
  year: string,
  expectedEmail: string
): Promise<PersonalLink> {
  const cleanYear = year.trim();
  const emailNormalized = normalizeEmail(expectedEmail);
  if (!isValidEmailFormat(emailNormalized)) {
    throw new Error('Veuillez saisir votre adresse e-mail avant de confirmer votre identité.');
  }

  const previousUid = auth.currentUser?.uid || null;
  let signedInTemporarily = false;

  try {
    let activeUser = auth.currentUser;
    const currentEmailNorm = activeUser?.email ? normalizeEmail(activeUser.email) : '';

    // Require fresh Google OAuth proof matching the participant's exact verified email
    if (!activeUser || !activeUser.emailVerified || currentEmailNorm !== emailNormalized) {
      const cred = await signInWithPopup(auth, googleProvider);
      activeUser = cred.user;
      signedInTemporarily = previousUid === null || previousUid !== activeUser.uid;
    }

    const verifiedEmail = activeUser?.email ? normalizeEmail(activeUser.email) : '';
    if (!activeUser?.emailVerified || !verifiedEmail) {
      throw new Error(
        "Votre compte Google n'a pas d'adresse e-mail vérifiée. Impossible de confirmer votre identité."
      );
    }

    if (verifiedEmail !== emailNormalized) {
      throw new Error(
        `L'adresse e-mail vérifiée (${verifiedEmail}) ne correspond pas à celle saisie (${emailNormalized}). Connectez-vous avec le compte exactement utilisé lors de votre première inscription.`
      );
    }

    const emailHash = await hashEmailForEdition(cleanYear, emailNormalized);
    const participantSnap = await getDoc(
      doc(db, 'editions', cleanYear, 'participants', emailHash)
    );
    if (!participantSnap.exists()) {
      throw new Error(
        `Aucune participation n'a été trouvée pour l'adresse ${emailNormalized} sur l'édition ${cleanYear}.`
      );
    }

    const participant = participantSnap.data() as Participant;
    const personalLink = await getPersonalLink(participant.personalToken);
    if (!personalLink) {
      throw new Error(
        "Votre lien personnel a été révoqué ou n'est plus disponible. Contactez l'administration de la MCA."
      );
    }

    return personalLink;
  } catch (err) {
    const code = (err as { code?: string })?.code || '';
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      throw new Error('La fenêtre de vérification Google a été fermée avant la confirmation.');
    }
    if (code === 'auth/popup-blocked') {
      throw new Error(
        'Votre navigateur a bloqué la fenêtre de vérification Google. Autorisez les pop-ups pour ce site ou utilisez votre code personnel.'
      );
    }
    throw err;
  } finally {
    // Sign out temporary participant session cleanly so no unintended session remains active
    if (signedInTemporarily && !previousUid) {
      await signOut(auth).catch(() => undefined);
    }
  }
}

// ---------- PERSONAL LINKS & DOWNLOAD TRACKING ----------

export async function getPersonalLink(token: string): Promise<PersonalLink | null> {
  if (!token || token.length < 32 || !/^[a-zA-Z0-9_-]+$/.test(token)) {
    return null;
  }
  const path = `personalLinks/${token}`;
  try {
    const snap = await getDoc(doc(db, 'personalLinks', token));
    if (!snap.exists()) return null;
    const data = snap.data() as PersonalLink;
    if (data.revoked) return null;
    return data;
  } catch (error) {
    // Permission denied means either revoked or invalid token
    if (error instanceof Error && error.message.toLowerCase().includes('permission')) {
      return null;
    }
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function incrementPersonalLinkDownload(token: string): Promise<void> {
  const path = `personalLinks/${token}`;
  try {
    await runTransaction(db, async (tx) => {
      const linkRef = doc(db, 'personalLinks', token);
      const snap = await tx.get(linkRef);
      if (!snap.exists()) return;
      const data = snap.data() as PersonalLink;
      if (data.revoked) return;
      tx.update(linkRef, {
        downloadCount: Number(data.downloadCount || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    console.warn('Download counter update skipped:', error);
  }
}

export async function listAllPersonalLinks(): Promise<PersonalLink[]> {
  const path = 'personalLinks';
  try {
    const snap = await getDocs(collection(db, 'personalLinks'));
    return snap.docs.map((d) => d.data() as PersonalLink);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ---------- PARTICIPANTS (ADMIN ONLY) ----------

export async function listParticipants(year: string): Promise<Participant[]> {
  const path = `editions/${year}/participants`;
  try {
    const snap = await getDocs(collection(db, 'editions', year, 'participants'));
    return snap.docs
      .map((d) => d.data() as Participant)
      .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function revokeAndRenewPersonalLink(
  participant: Participant,
  edition: Edition,
  settings: GeneralSettings
): Promise<string> {
  const newToken = generateSecureToken(24);
  const path = `personalLinks/${newToken}`;
  try {
    const batch = writeBatch(db);
    // Revoke old link if it exists
    const oldLinkRef = doc(db, 'personalLinks', participant.personalToken);
    const oldLinkSnap = await getDoc(oldLinkRef);
    if (oldLinkSnap.exists()) {
      batch.update(oldLinkRef, {
        revoked: true,
        updatedAt: serverTimestamp(),
      });
    }

    // Create fresh secure personal link (no email exposed)
    batch.set(doc(db, 'personalLinks', newToken), {
      token: newToken,
      editionYear: participant.editionYear,
      participantId: participant.emailHash,
      fullName: participant.fullName,
      editionTitle: edition.title,
      theme: edition.theme,
      baseVerseReference: edition.baseVerseReference,
      baseVerseText: edition.baseVerseText,
      verseId: participant.verseId,
      verseReference: participant.verseReference,
      verseText: participant.verseText,
      verseTranslation: participant.verseTranslation,
      templateId: edition.templateId,
      motto: settings.motto || MCA_MOTTO,
      logoUrl: settings.officialLogoUrl || OFFICIAL_MCA_LOGO_URL,
      revoked: false,
      downloadCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Update participant pointer to new token
    batch.update(doc(db, 'editions', participant.editionYear, 'participants', participant.emailHash), {
      personalToken: newToken,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return newToken;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function revokePersonalLinkOnly(token: string): Promise<void> {
  const path = `personalLinks/${token}`;
  try {
    await updateDoc(doc(db, 'personalLinks', token), {
      revoked: true,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// Complete GDPR / privacy deletion for a participant
export async function deleteParticipantComplete(
  year: string,
  emailHash: string,
  personalToken?: string
): Promise<void> {
  const path = `editions/${year}/participants/${emailHash}`;
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'editions', year, 'participants', emailHash));
    batch.delete(doc(db, 'editions', year, 'emailLocks', emailHash));
    if (personalToken) {
      batch.delete(doc(db, 'personalLinks', personalToken));
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ---------- DELETION REQUESTS ----------

export async function submitDeletionRequest(params: {
  editionYear: string;
  fullName: string;
  email: string;
  reason?: string;
}): Promise<string> {
  const reqId = generateDocId('del');
  const emailNormalized = normalizeEmail(params.email);
  const emailHash = await hashEmailForEdition(params.editionYear, emailNormalized);
  const path = `deletionRequests/${reqId}`;
  try {
    await setDoc(doc(db, 'deletionRequests', reqId), {
      editionYear: params.editionYear,
      fullName: params.fullName.trim().slice(0, 140),
      email: emailNormalized.slice(0, 254),
      emailHash,
      reason: (params.reason || '').trim().slice(0, 1000),
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return reqId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function listDeletionRequests(): Promise<DeletionRequest[]> {
  const path = 'deletionRequests';
  try {
    const snap = await getDocs(
      query(collection(db, 'deletionRequests'), orderBy('createdAt', 'desc'))
    );
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<DeletionRequest, 'id'>) }));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function updateDeletionRequestStatus(
  reqId: string,
  status: 'pending' | 'completed' | 'rejected'
): Promise<void> {
  const path = `deletionRequests/${reqId}`;
  try {
    await updateDoc(doc(db, 'deletionRequests', reqId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ---------- ADMINISTRATORS RBAC ----------

export async function listAdmins(): Promise<AdminUser[]> {
  const path = 'admins';
  try {
    const snap = await getDocs(collection(db, 'admins'));
    return snap.docs.map((d) => d.data() as AdminUser);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAdminInvites(): Promise<AdminInvite[]> {
  const path = 'adminInvites';
  try {
    const snap = await getDocs(collection(db, 'adminInvites'));
    return snap.docs.map((d) => d.data() as AdminInvite);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function createAdminInvite(params: {
  email: string;
  displayName: string;
  role: AdminRole;
  invitedBy: string;
}): Promise<void> {
  const emailNormalized = normalizeEmail(params.email);
  if (!isValidEmailFormat(emailNormalized)) {
    throw new Error('Adresse e-mail invalide.');
  }
  const emailHash = await hashEmailGlobal(emailNormalized);
  const path = `adminInvites/${emailHash}`;
  try {
    await setDoc(doc(db, 'adminInvites', emailHash), {
      email: emailNormalized,
      emailHash,
      displayName: params.displayName.trim().slice(0, 120),
      role: params.role,
      invitedBy: params.invitedBy,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteAdminInvite(emailHash: string): Promise<void> {
  const path = `adminInvites/${emailHash}`;
  try {
    await deleteDoc(doc(db, 'adminInvites', emailHash));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function updateAdminUser(
  uid: string,
  updates: { displayName?: string; role?: AdminRole; active?: boolean }
): Promise<void> {
  const path = `admins/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined)
      payload.displayName = updates.displayName.trim().slice(0, 120);
    if (updates.role !== undefined) payload.role = updates.role;
    if (updates.active !== undefined) payload.active = Boolean(updates.active);
    await updateDoc(doc(db, 'admins', uid), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function removeAdminUser(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
