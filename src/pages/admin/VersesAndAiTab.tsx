import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookCheck,
  Check,
  CheckCircle2,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { BIBLE_TRANSLATIONS } from '../../constants/mca';
import {
  normalizeBibleReferenceKey,
  parseAndValidateBibleReference,
} from '../../lib/bibleValidator';
import {
  ApiServiceError,
  GeminiDiagnosticReport,
  GeminiErrorRecord,
  getGeminiStatus,
  requestGeminiVerseProposals,
  runGeminiDiagnostic,
} from '../../services/apiService';
import {
  addVersesBatch,
  deleteVerseAndSyncPool,
  updateVerseAndSyncPool,
} from '../../services/firestoreService';
import { Edition, GeminiVerseProposal, Verse, VerseStatus } from '../../types';

interface VersesAndAiProps {
  mode: 'library' | 'ai';
  editions: Edition[];
  selectedYear: string;
  onSelectYear: (year: string) => void;
  verses: Verse[];
  adminUid: string;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
  onChanged: () => Promise<void>;
}

interface ProposalDraft extends GeminiVerseProposal {
  localId: string;
}

const STATUS_LABELS: Record<VerseStatus, string> = {
  pending: 'En attente',
  approved: 'Approuvé',
  rejected: 'Rejeté',
};

export function VersesAndAiTab({
  mode,
  editions,
  selectedYear,
  onSelectYear,
  verses,
  adminUid,
  getIdToken,
  onChanged,
}: VersesAndAiProps) {
  const activeEdition = editions.find((e) => e.year === selectedYear) || editions[0] || null;

  // Library filters
  const [statusFilter, setStatusFilter] = useState<'all' | VerseStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Manual verse addition (usable from both Library and AI views)
  const [showAddForm, setShowAddForm] = useState(false);
  const [manRef, setManRef] = useState('');
  const [manText, setManText] = useState('');
  const [manTrans, setManTrans] = useState<string>(BIBLE_TRANSLATIONS[0]);
  const [manRelation, setManRelation] = useState('');
  const [manStatus, setManStatus] = useState<VerseStatus>('pending');

  // Bulk import
  const [showImport, setShowImport] = useState(false);
  const [importRaw, setImportRaw] = useState('');

  // Edit existing verse in library
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editRef, setEditRef] = useState('');
  const [editText, setEditText] = useState('');
  const [editTrans, setEditTrans] = useState('');
  const [editRelation, setEditRelation] = useState('');

  // Gemini generation & live diagnostic state
  const [aiCount, setAiCount] = useState<10 | 20 | 30 | 50 | 100>(10);
  const [aiTranslation, setAiTranslation] = useState<string>(
    activeEdition?.baseVerseTranslation || BIBLE_TRANSLATIONS[0]
  );
  const [includeBaseVerse, setIncludeBaseVerse] = useState(false);
  const [allowSameChapter, setAllowSameChapter] = useState(true);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [geminiPrimaryModel, setGeminiPrimaryModel] = useState<string>('gemini-4-hydrogen');
  const [geminiFallbackModel, setGeminiFallbackModel] = useState<string>('gemini-3.1-flash-lite');
  const [geminiDiagnostic, setGeminiDiagnostic] = useState<GeminiDiagnosticReport | null>(null);
  const [geminiLastError, setGeminiLastError] = useState<GeminiErrorRecord | null>(null);
  const [diagRunning, setDiagRunning] = useState(false);
  const [aiGenerating, setAiGenerating] = useState(false);
  const generatingRef = useRef(false);
  const [aiProposals, setAiProposals] = useState<ProposalDraft[]>([]);
  const [aiDisclaimer, setAiDisclaimer] = useState<string | null>(null);
  const [aiVerifiedSummary, setAiVerifiedSummary] = useState<{
    verifiedCount: number;
    rejectedInvalidCount: number;
    modelUsed?: string;
    fallbackUsed?: boolean;
    diagnosticId?: string;
  } | null>(null);

  // Inline editing of a generated AI proposal before approval
  const [editingProposalId, setEditingProposalId] = useState<string | null>(null);
  const [propEditRef, setPropEditRef] = useState('');
  const [propEditText, setPropEditText] = useState('');
  const [propEditTrans, setPropEditTrans] = useState('');
  const [propEditRelation, setPropEditRelation] = useState('');

  // Bulk approval verification confirmation toggle
  const [bulkVerifiedConfirm, setBulkVerifiedConfirm] = useState(false);
  const [savingBatch, setSavingBatch] = useState(false);
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null);
  const [busyVerseId, setBusyVerseId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err' | 'warn';
    text: string;
    diagnosticId?: string;
  } | null>(null);

  // Keep translation aligned with the active edition whenever selected edition changes
  useEffect(() => {
    if (activeEdition?.baseVerseTranslation) {
      setAiTranslation(activeEdition.baseVerseTranslation);
      setManTrans(activeEdition.baseVerseTranslation);
    }
  }, [activeEdition?.year, activeEdition?.baseVerseTranslation]);

  // Clear stale AI proposals when switching year
  useEffect(() => {
    setAiProposals([]);
    setEditingProposalId(null);
    setBulkVerifiedConfirm(false);
    setAiVerifiedSummary(null);
  }, [selectedYear]);

  // Load server-side Gemini status & last diagnostic snapshot when entering AI mode
  useEffect(() => {
    if (mode !== 'ai') return;
    let cancelled = false;
    void getGeminiStatus(getIdToken)
      .then((status) => {
        if (cancelled) return;
        setGeminiConfigured(status.configured);
        if (status.primaryModel) setGeminiPrimaryModel(status.primaryModel);
        if (status.fallbackModel) setGeminiFallbackModel(status.fallbackModel);
        if (status.lastDiagnostic) setGeminiDiagnostic(status.lastDiagnostic);
        if (status.lastError) setGeminiLastError(status.lastError);
      })
      .catch(() => {
        if (!cancelled) setGeminiConfigured(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, getIdToken]);

  const existingRefKeySet = useMemo(() => {
    const set = new Set<string>();
    for (const v of verses) {
      const k = normalizeBibleReferenceKey(v.reference);
      if (k) set.add(k);
    }
    return set;
  }, [verses]);

  const filteredVerses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return verses.filter((v) => {
      if (statusFilter !== 'all' && v.status !== statusFilter) return false;
      if (!q) return true;
      return (
        v.reference.toLowerCase().includes(q) ||
        v.text.toLowerCase().includes(q) ||
        (v.themeRelation || '').toLowerCase().includes(q)
      );
    });
  }, [verses, statusFilter, searchQuery]);

  const counts = useMemo(
    () => ({
      all: verses.length,
      pending: verses.filter((v) => v.status === 'pending').length,
      approved: verses.filter((v) => v.status === 'approved').length,
      rejected: verses.filter((v) => v.status === 'rejected').length,
    }),
    [verses]
  );

  // Add single verse manually (duplicate-checked)
  const handleAddManual = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEdition) return;
    setFeedback(null);

    const refKey = normalizeBibleReferenceKey(manRef);
    if (!refKey) {
      setFeedback({ type: 'err', text: 'Veuillez indiquer une référence biblique valide.' });
      return;
    }
    if (existingRefKeySet.has(refKey)) {
      setFeedback({
        type: 'err',
        text: `La référence « ${manRef.trim()} » existe déjà dans la bibliothèque de l'édition ${activeEdition.year}.`,
      });
      return;
    }

    setSavingBatch(true);
    try {
      await addVersesBatch(
        activeEdition.year,
        [
          {
            reference: manRef,
            text: manText,
            translation: manTrans,
            themeRelation: manRelation,
            source: 'manual',
            status: manStatus,
          },
        ],
        adminUid
      );
      setManRef('');
      setManText('');
      setManRelation('');
      setShowAddForm(false);
      await onChanged();
      setFeedback({
        type: 'ok',
        text:
          manStatus === 'approved'
            ? 'Verset ajouté, approuvé et intégré au tirage de l’édition.'
            : 'Verset ajouté en statut « En attente » dans la bibliothèque.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Impossible d'enregistrer le verset dans Firestore.",
      });
    } finally {
      setSavingBatch(false);
    }
  };

  // Bulk import verses (format: Référence | Texte | Traduction | Relation)
  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEdition) return;
    setFeedback(null);
    const lines = importRaw
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean);

    const seenKeys = new Set<string>(existingRefKeySet);
    let skippedDuplicates = 0;

    const parsed: Array<{
      reference: string;
      text: string;
      translation: string;
      themeRelation: string;
      source: 'import';
      status: 'pending';
    }> = [];

    for (const line of lines) {
      const parts = line.split('|').map((p) => p.trim());
      if (parts.length < 2 || !parts[0] || !parts[1]) continue;
      const key = normalizeBibleReferenceKey(parts[0]);
      if (key && seenKeys.has(key)) {
        skippedDuplicates++;
        continue;
      }
      if (key) seenKeys.add(key);
      parsed.push({
        reference: parts[0],
        text: parts[1],
        translation: parts[2] || activeEdition.baseVerseTranslation || BIBLE_TRANSLATIONS[0],
        themeRelation: parts[3] || '',
        source: 'import',
        status: 'pending',
      });
    }

    if (parsed.length === 0) {
      setFeedback({
        type: 'err',
        text:
          skippedDuplicates > 0
            ? `Toutes les références saisies existent déjà dans l'édition ${activeEdition.year}.`
            : 'Aucune ligne valide détectée. Utilisez le format : Référence | Texte du verset | Traduction | Relation',
      });
      return;
    }

    setSavingBatch(true);
    try {
      await addVersesBatch(activeEdition.year, parsed, adminUid);
      setImportRaw('');
      setShowImport(false);
      await onChanged();
      setFeedback({
        type: 'ok',
        text:
          skippedDuplicates > 0
            ? `${parsed.length} verset(s) importé(s) en statut « En attente » (${skippedDuplicates} doublon(s) ignoré(s)).`
            : `${parsed.length} verset(s) importé(s) en statut « En attente » pour validation.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Échec de l'importation dans Firestore.",
      });
    } finally {
      setSavingBatch(false);
    }
  };

  // Approve / Reject / Edit / Delete existing library verse
  const handleChangeStatus = async (verseId: string, status: VerseStatus) => {
    if (!activeEdition) return;
    setBusyVerseId(verseId);
    setFeedback(null);
    try {
      await updateVerseAndSyncPool(activeEdition.year, verseId, { status }, adminUid);
      await onChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur de mise à jour du statut dans Firestore.',
      });
    } finally {
      setBusyVerseId(null);
    }
  };

  const startEdit = (v: Verse) => {
    setEditingId(v.id);
    setEditRef(v.reference);
    setEditText(v.text);
    setEditTrans(v.translation);
    setEditRelation(v.themeRelation || '');
  };

  const saveEdit = async (verseId: string) => {
    if (!activeEdition) return;
    setBusyVerseId(verseId);
    setFeedback(null);
    try {
      await updateVerseAndSyncPool(
        activeEdition.year,
        verseId,
        {
          reference: editRef,
          text: editText,
          translation: editTrans,
          themeRelation: editRelation,
        },
        adminUid
      );
      setEditingId(null);
      await onChanged();
      setFeedback({ type: 'ok', text: 'Verset modifié et enregistré.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de modifier le verset.',
      });
    } finally {
      setBusyVerseId(null);
    }
  };

  const handleDelete = async (verseId: string) => {
    if (!activeEdition) return;
    setBusyVerseId(verseId);
    setFeedback(null);
    try {
      await deleteVerseAndSyncPool(activeEdition.year, verseId);
      await onChanged();
      setFeedback({ type: 'ok', text: 'Verset supprimé de la bibliothèque.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de supprimer le verset.',
      });
    } finally {
      setBusyVerseId(null);
    }
  };

  // ---------------- GEMINI LIVE DIAGNOSTIC ----------------
  const handleRunGeminiDiagnostic = async () => {
    if (diagRunning) return;
    setDiagRunning(true);
    setFeedback(null);
    try {
      const report = await runGeminiDiagnostic(getIdToken);
      setGeminiDiagnostic(report);
      setGeminiConfigured(report.apiKeyPresent);
      setGeminiLastError(report.lastError);
      setFeedback({
        type: report.canGenerateTestResponse ? 'ok' : 'err',
        text: report.summary,
        diagnosticId: report.diagnosticId,
      });
    } catch (err) {
      const diagId = err instanceof ApiServiceError ? err.diagnosticId : undefined;
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Impossible de réaliser le test de diagnostic Gemini.',
        diagnosticId: diagId,
      });
    } finally {
      setDiagRunning(false);
    }
  };

  // ---------------- GEMINI AI GENERATION ----------------
  const handleGenerateAi = async () => {
    // Synchronous guard blocking accidental double-clicks before state re-renders
    if (generatingRef.current || aiGenerating) return;

    if (!activeEdition) {
      setFeedback({
        type: 'err',
        text: "Aucune édition annuelle sélectionnée. Créez ou sélectionnez d'abord une édition.",
      });
      return;
    }

    generatingRef.current = true;
    setAiGenerating(true);
    setFeedback(null);
    setEditingProposalId(null);
    setBulkVerifiedConfirm(false);

    // IMPORTANT: Do NOT clear `aiProposals` before the request succeeds.
    // Previously generated proposals remain preserved on screen if Gemini fails.
    const hadPreviousProposals = aiProposals.length > 0;

    try {
      const res = await requestGeminiVerseProposals(getIdToken, {
        year: activeEdition.year,
        theme: activeEdition.theme,
        baseVerseReference: activeEdition.baseVerseReference,
        baseVerseText: activeEdition.baseVerseText,
        spiritualOrientation: activeEdition.spiritualOrientation || '',
        translation: aiTranslation,
        count: aiCount,
        existingReferences: verses.map((v) => v.reference),
        includeBaseVerse,
        allowSameChapter,
      });

      const drafts: ProposalDraft[] = res.proposals.map((p, idx) => ({
        ...p,
        localId: `prop_${Date.now()}_${idx}`,
      }));

      setGeminiConfigured(true);

      if (drafts.length === 0) {
        setFeedback({
          type: 'err',
          text: hadPreviousProposals
            ? "Aucune nouvelle proposition biblique exploitable n'a pu être retenue après le contrôle des références et des doublons. Les propositions précédentes ont été conservées."
            : "Aucune nouvelle proposition biblique exploitable n'a pu être retenue après le contrôle des références et des doublons. Essayez de relancer ou d'ajuster les options.",
          diagnosticId: res.diagnosticId,
        });
      } else {
        setAiProposals(drafts);
        setAiDisclaimer(res.disclaimer);
        setAiVerifiedSummary({
          verifiedCount: res.verifiedCount,
          rejectedInvalidCount: res.rejectedInvalidCount,
          modelUsed: res.model,
          fallbackUsed: res.fallbackUsed,
          diagnosticId: res.diagnosticId,
        });

        const fallbackNote = res.fallbackUsed
          ? ` (modèle de secours ${res.model} activé automatiquement)`
          : ` (modèle ${res.model})`;

        if (res.partialFailure && res.warningMessage) {
          setFeedback({
            type: 'warn',
            text: `${res.warningMessage}${fallbackNote} Vérifiez et approuvez les versets ci-dessous.`,
            diagnosticId: res.diagnosticId,
          });
        } else {
          setFeedback({
            type: 'ok',
            text: `${drafts.length} proposition(s) biblique(s) générée(s) par Gemini pour l'édition ${activeEdition.year}${res.verifiedCount > 0 ? ` (${res.verifiedCount} vérifiée(s) sur Louis Segond 1910)` : ''}${fallbackNote}. Approuvez, modifiez ou rejetez chaque verset ci-dessous.`,
            diagnosticId: res.diagnosticId,
          });
        }
      }
    } catch (err) {
      const apiErr = err instanceof ApiServiceError ? err : null;
      const baseMessage =
        err instanceof Error ? err.message : 'Erreur lors de la génération via Gemini.';
      if (apiErr?.errorCode === 'MISSING_API_KEY' || baseMessage.includes('GEMINI_API_KEY')) {
        setGeminiConfigured(false);
      }
      if (apiErr) {
        setGeminiLastError({
          diagnosticId: apiErr.diagnosticId || 'N/A',
          timestamp: new Date().toISOString(),
          errorCode: apiErr.errorCode,
          httpStatus: apiErr.status,
          message: baseMessage,
        });
      }
      setFeedback({
        type: 'err',
        text: hadPreviousProposals
          ? `${baseMessage} Les propositions précédentes ont été conservées.`
          : baseMessage,
        diagnosticId: apiErr?.diagnosticId,
      });
    } finally {
      generatingRef.current = false;
      setAiGenerating(false);
    }
  };

  // Start inline edit of a generated AI proposal
  const startProposalEdit = (prop: ProposalDraft) => {
    setEditingProposalId(prop.localId);
    setPropEditRef(prop.reference);
    setPropEditText(prop.text);
    setPropEditTrans(prop.translation || aiTranslation);
    setPropEditRelation(prop.themeRelation || '');
  };

  const applyProposalEdit = (localId: string): ProposalDraft | null => {
    const parsed = parseAndValidateBibleReference({ reference: propEditRef });
    if (!propEditRef.trim() || !propEditText.trim()) {
      setFeedback({
        type: 'err',
        text: 'La référence et le texte biblique sont obligatoires.',
      });
      return null;
    }

    let updatedDraft: ProposalDraft | null = null;
    setAiProposals((prev) =>
      prev.map((p) => {
        if (p.localId !== localId) return p;
        updatedDraft = {
          ...p,
          book: parsed.book?.name || p.book,
          chapter: parsed.chapter ? String(parsed.chapter) : p.chapter,
          verse: parsed.verseStart
            ? parsed.verseEnd
              ? `${parsed.verseStart}-${parsed.verseEnd}`
              : String(parsed.verseStart)
            : p.verse,
          reference: parsed.valid ? parsed.canonicalReference : propEditRef.trim(),
          text: propEditText.trim().replace(/^«\s*|\s*»$/g, ''),
          translation: propEditTrans.trim() || aiTranslation,
          themeRelation: propEditRelation.trim(),
          verificationStatus: parsed.valid ? 'reference_valid_text_to_verify' : 'needs_review',
          verificationNote: parsed.valid
            ? 'Modifié manuellement par l’administrateur (référence canonique valide).'
            : parsed.issue || 'Référence modifiée — vérifiez la syntaxe avant approbation.',
        };
        return updatedDraft;
      })
    );
    setEditingProposalId(null);
    return updatedDraft;
  };

  // Approve a single generated proposal -> saves immediately to Firestore as 'approved' + syncs drawState/pool
  const handleApproveSingleProposal = async (prop: ProposalDraft) => {
    if (!activeEdition) return;
    const refKey = normalizeBibleReferenceKey(prop.reference);
    if (existingRefKeySet.has(refKey)) {
      setFeedback({
        type: 'err',
        text: `La référence « ${prop.reference} » est déjà présente dans la bibliothèque de l'édition ${activeEdition.year}.`,
      });
      return;
    }

    setBusyProposalId(prop.localId);
    setFeedback(null);
    try {
      await addVersesBatch(
        activeEdition.year,
        [
          {
            reference: prop.reference,
            text: prop.text,
            translation: prop.translation || aiTranslation,
            themeRelation: prop.themeRelation,
            source: 'gemini',
            status: 'approved',
          },
        ],
        adminUid
      );
      setAiProposals((prev) => prev.filter((p) => p.localId !== prop.localId));
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `« ${prop.reference} » approuvé, sauvegardé dans Firestore et activé pour le tirage équilibré ${activeEdition.year}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Échec de la sauvegarde Firestore : ${err.message}`
            : "Impossible d'approuver et sauvegarder ce verset dans Firestore.",
      });
    } finally {
      setBusyProposalId(null);
    }
  };

  // Reject a single generated proposal -> removes without adding to Firestore or draw pool
  const handleRejectSingleProposal = (localId: string) => {
    setAiProposals((prev) => prev.filter((p) => p.localId !== localId));
    if (editingProposalId === localId) {
      setEditingProposalId(null);
    }
  };

  // Approve ALL remaining proposals after admin verification
  const handleApproveAllProposals = async () => {
    if (!activeEdition || aiProposals.length === 0) return;
    if (!bulkVerifiedConfirm) {
      setFeedback({
        type: 'err',
        text: "Cochez la case de confirmation de vérification avant d'approuver l'ensemble du lot.",
      });
      return;
    }

    const seenKeys = new Set<string>(existingRefKeySet);
    const toApprove: ProposalDraft[] = [];
    let skippedDuplicates = 0;

    for (const p of aiProposals) {
      const k = normalizeBibleReferenceKey(p.reference);
      if (k && seenKeys.has(k)) {
        skippedDuplicates++;
        continue;
      }
      if (k) seenKeys.add(k);
      toApprove.push(p);
    }

    if (toApprove.length === 0) {
      setFeedback({
        type: 'err',
        text: `Toutes les propositions restantes existent déjà dans l'édition ${activeEdition.year}.`,
      });
      return;
    }

    setSavingBatch(true);
    setFeedback(null);
    try {
      await addVersesBatch(
        activeEdition.year,
        toApprove.map((p) => ({
          reference: p.reference,
          text: p.text,
          translation: p.translation || aiTranslation,
          themeRelation: p.themeRelation,
          source: 'gemini',
          status: 'approved',
        })),
        adminUid
      );
      setAiProposals([]);
      setBulkVerifiedConfirm(false);
      await onChanged();
      setFeedback({
        type: 'ok',
        text:
          skippedDuplicates > 0
            ? `${toApprove.length} verset(s) approuvé(s) et intégré(s) au tirage ${activeEdition.year} (${skippedDuplicates} doublon(s) ignoré(s)).`
            : `${toApprove.length} verset(s) approuvé(s), sauvegardé(s) dans Firestore et activé(s) pour le tirage équilibré ${activeEdition.year}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Échec de la sauvegarde Firestore : ${err.message}`
            : "Échec de l'approbation groupée dans Firestore.",
      });
    } finally {
      setSavingBatch(false);
    }
  };

  // Save all remaining proposals in 'pending' status (for deferred moderation in Library)
  const handleSaveAllAsPending = async () => {
    if (!activeEdition || aiProposals.length === 0) return;
    const seenKeys = new Set<string>(existingRefKeySet);
    const toSave = aiProposals.filter((p) => {
      const k = normalizeBibleReferenceKey(p.reference);
      if (k && seenKeys.has(k)) return false;
      if (k) seenKeys.add(k);
      return true;
    });

    if (toSave.length === 0) {
      setFeedback({
        type: 'err',
        text: `Toutes ces références existent déjà dans la bibliothèque ${activeEdition.year}.`,
      });
      return;
    }

    setSavingBatch(true);
    setFeedback(null);
    try {
      await addVersesBatch(
        activeEdition.year,
        toSave.map((p) => ({
          reference: p.reference,
          text: p.text,
          translation: p.translation || aiTranslation,
          themeRelation: p.themeRelation,
          source: 'gemini',
          status: 'pending',
        })),
        adminUid
      );
      setAiProposals([]);
      setBulkVerifiedConfirm(false);
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `${toSave.length} proposition(s) enregistrée(s) en statut « En attente » dans la bibliothèque ${activeEdition.year}. Elles ne seront distribuées qu'après approbation.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? `Échec de la sauvegarde Firestore : ${err.message}`
            : "Échec de l'enregistrement des propositions.",
      });
    } finally {
      setSavingBatch(false);
    }
  };

  const handleClearAllProposals = () => {
    setAiProposals([]);
    setEditingProposalId(null);
    setBulkVerifiedConfirm(false);
    setAiVerifiedSummary(null);
    setFeedback(null);
  };

  const renderManualAddForm = () => (
    <form
      onSubmit={handleAddManual}
      className="bg-white border border-[#D4AF37] rounded-xl p-6 space-y-4"
    >
      <div className="flex items-center justify-between border-b border-stone-200 pb-3">
        <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
          Ajouter manuellement un verset complémentaire ({selectedYear})
        </h2>
        <button
          type="button"
          onClick={() => setShowAddForm(false)}
          className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
        >
          Fermer
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Référence</label>
          <input
            type="text"
            required
            placeholder="Ex. : Deutéronome 28:8"
            value={manRef}
            onChange={(e) => setManRef(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Traduction</label>
          <select
            value={manTrans}
            onChange={(e) => setManTrans(e.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
          >
            {BIBLE_TRANSLATIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">Statut initial</label>
          <select
            value={manStatus}
            onChange={(e) => setManStatus(e.target.value as VerseStatus)}
            className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
          >
            <option value="pending">En attente de validation</option>
            <option value="approved">Approuvé immédiatement</option>
          </select>
        </div>
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Texte biblique exact
        </label>
        <textarea
          required
          rows={2}
          value={manText}
          onChange={(e) => setManText(e.target.value)}
          className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
        />
      </div>
      <div>
        <label className="block text-xs font-semibold text-slate-700 mb-1">
          Relation avec le thème annuel
        </label>
        <input
          type="text"
          value={manRelation}
          onChange={(e) => setManRelation(e.target.value)}
          placeholder="Courte explication spirituelle…"
          className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
        />
      </div>
      <div className="flex justify-end">
        <button
          type="submit"
          disabled={savingBatch}
          className="px-5 py-2 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer disabled:opacity-60"
        >
          {savingBatch ? 'Enregistrement…' : 'Enregistrer le verset'}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B]">
            {mode === 'library'
              ? `Bibliothèque des versets — Édition ${selectedYear}`
              : `Génération IA des versets (Gemini) — Édition ${selectedYear}`}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {mode === 'library'
              ? 'Seuls les versets au statut « Approuvé » participent au tirage individuel équilibré.'
              : "Assistant de recherche biblique relié au thème annuel et au verset de base de l'édition."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedYear}
            onChange={(e) => onSelectYear(e.target.value)}
            className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-sm font-medium"
          >
            {editions.map((ed) => (
              <option key={ed.year} value={ed.year}>
                Édition {ed.year}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => {
              setShowAddForm((p) => !p);
              setShowImport(false);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 text-[#E6C767]" />
            Ajouter manuellement un verset
          </button>

          {mode === 'library' && (
            <button
              type="button"
              onClick={() => {
                setShowImport((p) => !p);
                setShowAddForm(false);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-slate-700 hover:bg-stone-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Upload className="w-3.5 h-3.5" />
              Importer une liste
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-lg px-4 py-3 text-sm border space-y-1 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : feedback.type === 'warn'
                ? 'bg-amber-50 border-amber-300 text-amber-950'
                : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <p>{feedback.text}</p>
          {feedback.diagnosticId && (
            <p className="text-[11px] font-mono opacity-80">
              Identifiant de diagnostic : {feedback.diagnosticId}
            </p>
          )}
        </div>
      )}

      {/* Manual add form accessible from both AI and Library tabs */}
      {showAddForm && activeEdition && renderManualAddForm()}

      {/* ---------------- AI GENERATION MODE ---------------- */}
      {mode === 'ai' && !activeEdition && (
        <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-sm text-slate-600">
          Aucune édition annuelle n&apos;est encore configurée. Créez d&apos;abord une édition dans
          l&apos;onglet « Gestion des années ».
        </div>
      )}

      {mode === 'ai' && activeEdition && (
        <div className="space-y-6">
          {/* ÉTAT DU SERVICE GEMINI (Diagnostic réel côté serveur) */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-stone-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-[#0B1B3B] text-[#E6C767] flex items-center justify-center shrink-0">
                  <Activity className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-[#0B1B3B]">
                    ÉTAT DU SERVICE GEMINI
                  </h2>
                  <p className="text-xs text-slate-500">
                    Vérification réelle côté serveur (clé API jamais exposée dans le navigateur).
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={diagRunning || aiGenerating}
                onClick={handleRunGeminiDiagnostic}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#0B1B3B] bg-white hover:bg-stone-50 text-[#0B1B3B] text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                {diagRunning ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Test réel en cours…
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-3.5 h-3.5" />
                    Tester la connexion Gemini
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Configuration API (GEMINI_API_KEY)
                </p>
                <p
                  className={`font-semibold ${
                    geminiConfigured === true
                      ? 'text-emerald-700'
                      : geminiConfigured === false
                        ? 'text-red-700'
                        : 'text-slate-600'
                  }`}
                >
                  {geminiConfigured === true
                    ? 'Présente côté serveur'
                    : geminiConfigured === false
                      ? 'Absente côté serveur'
                      : 'Vérification en attente'}
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Connexion effective à Gemini
                </p>
                <p
                  className={`font-semibold ${
                    geminiDiagnostic
                      ? geminiDiagnostic.connectivityOk
                        ? 'text-emerald-700'
                        : 'text-red-700'
                      : 'text-slate-600'
                  }`}
                >
                  {geminiDiagnostic
                    ? geminiDiagnostic.connectivityOk
                      ? 'Connecté à Google Gemini'
                      : `Échec (${geminiDiagnostic.category})`
                    : 'Cliquez sur « Tester la connexion Gemini »'}
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Réponse de test réelle
                </p>
                <p
                  className={`font-semibold ${
                    geminiDiagnostic
                      ? geminiDiagnostic.canGenerateTestResponse
                        ? 'text-emerald-700'
                        : 'text-red-700'
                      : 'text-slate-600'
                  }`}
                >
                  {geminiDiagnostic
                    ? geminiDiagnostic.canGenerateTestResponse
                      ? 'Opérationnelle'
                      : 'Indisponible'
                    : 'Non testée'}
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Modèle principal ({geminiPrimaryModel})
                </p>
                <p
                  className={`font-semibold ${
                    geminiDiagnostic
                      ? geminiDiagnostic.primaryModel.available
                        ? 'text-emerald-700'
                        : 'text-red-700'
                      : 'text-slate-600'
                  }`}
                >
                  {geminiDiagnostic
                    ? geminiDiagnostic.primaryModel.available
                      ? `Disponible (${geminiDiagnostic.primaryModel.latencyMs} ms)`
                      : `Indisponible (${geminiDiagnostic.primaryModel.errorCode || 'Erreur'})`
                    : 'Configuré · Non testé'}
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Modèle de secours ({geminiFallbackModel})
                </p>
                <p
                  className={`font-semibold ${
                    geminiDiagnostic
                      ? geminiDiagnostic.fallbackModel.available
                        ? 'text-emerald-700'
                        : 'text-amber-700'
                      : 'text-slate-600'
                  }`}
                >
                  {geminiDiagnostic
                    ? geminiDiagnostic.fallbackModel.available
                      ? `Disponible (${geminiDiagnostic.fallbackModel.latencyMs} ms)`
                      : `Indisponible (${geminiDiagnostic.fallbackModel.errorCode || 'Erreur'})`
                    : 'Configuré · Non testé'}
                </p>
              </div>

              <div className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-1">
                <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide">
                  Dernier test exécuté
                </p>
                <p className="font-mono text-[11px] text-slate-700 tabular-nums">
                  {geminiDiagnostic?.testedAt
                    ? new Date(geminiDiagnostic.testedAt).toLocaleString('fr-FR')
                    : 'Aucun test effectué'}
                </p>
              </div>
            </div>

            {geminiLastError && (
              <div className="bg-red-50/70 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-900 space-y-0.5">
                <p className="font-semibold">
                  Dernière erreur rencontrée ({geminiLastError.errorCode} · HTTP{' '}
                  {geminiLastError.httpStatus})
                </p>
                <p>{geminiLastError.message}</p>
                <p className="font-mono text-[11px] text-red-700">
                  ID : {geminiLastError.diagnosticId} ·{' '}
                  {new Date(geminiLastError.timestamp).toLocaleString('fr-FR')}
                </p>
              </div>
            )}
          </div>

          {geminiConfigured === false && (
            <div className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-sm text-red-900">
              <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Clé GEMINI_API_KEY absente sur le serveur</p>
                <p className="text-xs mt-1 leading-relaxed">
                  Pour activer la génération Gemini dans Google AI Studio, ouvrez{' '}
                  <strong>Paramètres &gt; Secrets</strong>, ajoutez la variable secrète{' '}
                  <code className="font-mono bg-red-100 px-1 py-0.5 rounded">GEMINI_API_KEY</code>{' '}
                  avec votre clé API Gemini, puis redémarrez le serveur. La clé reste strictement
                  côté serveur.
                </p>
              </div>
            </div>
          )}

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-start gap-3 text-sm text-amber-950">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                Principe biblique MCA — Contrôle et validation humaine obligatoires
              </p>
              <p className="text-xs mt-1 leading-relaxed">
                Gemini propose des passages bibliques en lien avec le thème annuel. Chaque référence
                est contrôlée sur le canon biblique (et vérifiée sur le texte Louis Segond 1910
                lorsque cette traduction est sélectionnée). Aucun verset n&apos;entre dans le tirage
                des participants sans votre clic explicite sur <strong>Approuver</strong>.
              </p>
            </div>
          </div>

          {/* Active Edition Auto-Loaded Context + Generator Form */}
          <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm bg-stone-50 border border-stone-200 rounded-lg p-4">
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                  Année &amp; Thème annuel ({activeEdition.year})
                </p>
                <p className="font-semibold text-[#0B1B3B]">{activeEdition.theme}</p>
                {activeEdition.spiritualOrientation && (
                  <p className="text-xs text-slate-600 leading-relaxed pt-1">
                    Orientation : {activeEdition.spiritualOrientation}
                  </p>
                )}
              </div>
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-wider text-slate-500 font-semibold">
                  Verset de base ({includeBaseVerse ? 'autorisé sur demande' : 'exclu par défaut'})
                </p>
                <p className="font-semibold text-[#0B1B3B]">
                  {activeEdition.baseVerseReference}{' '}
                  <span className="font-normal text-slate-600">
                    ({activeEdition.baseVerseTranslation})
                  </span>
                </p>
                {activeEdition.baseVerseText && (
                  <p className="text-xs text-slate-700 italic leading-relaxed">
                    « {activeEdition.baseVerseText} »
                  </p>
                )}
                <p className="text-[11px] text-slate-500 pt-1">
                  Bibliothèque actuelle {activeEdition.year} :{' '}
                  <strong className="text-slate-700">{counts.approved} approuvé(s)</strong> ·{' '}
                  {counts.pending} en attente · {counts.all} au total
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Nombre de versets à générer
                </label>
                <div className="grid grid-cols-5 gap-1 p-1 bg-stone-100 rounded-lg">
                  {([10, 20, 30, 50, 100] as const).map((n) => (
                    <button
                      key={n}
                      type="button"
                      onClick={() => setAiCount(n)}
                      className={`py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer font-mono tabular-nums ${
                        aiCount === n
                          ? 'bg-white text-[#0B1B3B] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Traduction biblique souhaitée
                </label>
                <select
                  value={aiTranslation}
                  onChange={(e) => setAiTranslation(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm bg-white"
                >
                  {BIBLE_TRANSLATIONS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2 border-t border-stone-100">
              <div className="flex flex-col sm:flex-row sm:items-center gap-4 text-xs text-slate-700">
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={allowSameChapter}
                    onChange={(e) => setAllowSameChapter(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-400"
                  />
                  <span>Autoriser plusieurs versets d&apos;un même chapitre</span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={includeBaseVerse}
                    onChange={(e) => setIncludeBaseVerse(e.target.checked)}
                    className="w-4 h-4 rounded border-stone-400"
                  />
                  <span>Inclure le verset de base ({activeEdition.baseVerseReference})</span>
                </label>
              </div>

              <button
                type="button"
                disabled={aiGenerating}
                onClick={handleGenerateAi}
                className="py-3 px-6 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs sm:text-sm font-bold tracking-wide disabled:opacity-60 inline-flex items-center justify-center gap-2 cursor-pointer border border-[#B88A1E]/70 shrink-0"
              >
                {aiGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-[#E6C767]" />
                    Génération et contrôle biblique en cours…
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4 text-[#E6C767]" />
                    GÉNÉRER LES VERSETS AVEC GEMINI ({aiCount})
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Generated Proposals Review List */}
          {aiProposals.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-stone-200 space-y-3 bg-stone-50/70">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div>
                    <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                      Propositions générées ({aiProposals.length})
                    </h2>
                    {aiDisclaimer && (
                      <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                        {aiDisclaimer}
                      </p>
                    )}
                    {aiVerifiedSummary && aiVerifiedSummary.rejectedInvalidCount > 0 && (
                      <p className="text-[11px] text-amber-800 mt-0.5">
                        {aiVerifiedSummary.rejectedInvalidCount} référence(s) non conforme(s) ou
                        inexistante(s) ont été automatiquement écartées.
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={savingBatch}
                      onClick={handleSaveAllAsPending}
                      className="px-3 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-slate-700 hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                    >
                      Enregistrer en attente
                    </button>
                    <button
                      type="button"
                      disabled={savingBatch}
                      onClick={handleClearAllProposals}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-red-200 bg-white text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Tout supprimer
                    </button>
                  </div>
                </div>

                {/* Bulk Approval Bar (Requires explicit human verification checkbox) */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-stone-200">
                  <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={bulkVerifiedConfirm}
                      onChange={(e) => setBulkVerifiedConfirm(e.target.checked)}
                      className="w-4 h-4 rounded border-stone-400"
                    />
                    <span>
                      Je confirme avoir vérifié les références et les textes bibliques de ce lot
                      avant publication.
                    </span>
                  </label>
                  <button
                    type="button"
                    disabled={savingBatch || !bulkVerifiedConfirm}
                    onClick={handleApproveAllProposals}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    {savingBatch ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    )}
                    Tout approuver après vérification ({aiProposals.length})
                  </button>
                </div>
              </div>

              <div className="divide-y divide-stone-100">
                {aiProposals.map((prop) => {
                  const isEditingProp = editingProposalId === prop.localId;
                  const isBusy = busyProposalId === prop.localId;
                  const isAlreadyInLibrary = existingRefKeySet.has(
                    normalizeBibleReferenceKey(prop.reference)
                  );

                  return (
                    <div key={prop.localId} className="px-6 py-4 space-y-3">
                      {isEditingProp ? (
                        <div className="space-y-3 bg-stone-50 p-4 rounded-lg border border-stone-200">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Référence biblique
                              </label>
                              <input
                                type="text"
                                value={propEditRef}
                                onChange={(e) => setPropEditRef(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm font-semibold bg-white"
                              />
                            </div>
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                                Traduction
                              </label>
                              <input
                                type="text"
                                value={propEditTrans}
                                onChange={(e) => setPropEditTrans(e.target.value)}
                                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                              />
                            </div>
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Texte biblique
                            </label>
                            <textarea
                              rows={3}
                              value={propEditText}
                              onChange={(e) => setPropEditText(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                              Lien avec le thème annuel
                            </label>
                            <input
                              type="text"
                              value={propEditRelation}
                              onChange={(e) => setPropEditRelation(e.target.value)}
                              className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                            />
                          </div>
                          <div className="flex flex-wrap justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setEditingProposalId(null)}
                              className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
                            >
                              Annuler
                            </button>
                            <button
                              type="button"
                              onClick={() => applyProposalEdit(prop.localId)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold cursor-pointer"
                            >
                              Enregistrer la modification
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updated = applyProposalEdit(prop.localId);
                                if (updated) {
                                  void handleApproveSingleProposal(updated);
                                }
                              }}
                              className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Enregistrer et Approuver
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                          <div className="flex-1 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                              <span className="font-bold text-sm text-[#0B1B3B]">
                                {prop.reference}
                              </span>
                              <span>·</span>
                              <span>{prop.translation}</span>
                              <span>·</span>
                              {prop.verificationStatus === 'verified_source' ? (
                                <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold">
                                  <BookCheck className="w-3.5 h-3.5" />
                                  Texte vérifié (LSG 1910)
                                </span>
                              ) : (
                                <span className="text-amber-700 font-medium">
                                  Référence contrôlée · Texte à vérifier
                                </span>
                              )}
                              {isAlreadyInLibrary && (
                                <>
                                  <span>·</span>
                                  <span className="text-red-700 font-semibold">
                                    Déjà présent dans l&apos;édition {activeEdition.year}
                                  </span>
                                </>
                              )}
                            </div>

                            <p className="text-sm text-slate-900 leading-relaxed">
                              « {prop.text} »
                            </p>

                            {prop.themeRelation && (
                              <p className="text-xs text-slate-600">
                                Lien avec le thème : {prop.themeRelation}
                              </p>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              disabled={isBusy || savingBatch || isAlreadyInLibrary}
                              onClick={() => void handleApproveSingleProposal(prop)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 whitespace-nowrap"
                            >
                              {isBusy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Check className="w-3.5 h-3.5" />
                              )}
                              APPROUVER
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || savingBatch}
                              onClick={() => startProposalEdit(prop)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-slate-700 hover:bg-stone-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              MODIFIER
                            </button>
                            <button
                              type="button"
                              disabled={isBusy || savingBatch}
                              onClick={() => handleRejectSingleProposal(prop.localId)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <X className="w-3.5 h-3.5" />
                              REJETER
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ---------------- LIBRARY MODE ---------------- */}
      {mode === 'library' && (
        <div className="space-y-6">
          {/* Bulk Import Form */}
          {showImport && (
            <form
              onSubmit={handleBulkImport}
              className="bg-white border border-stone-300 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-stone-200 pb-3">
                <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                  Importer une liste de versets ({selectedYear})
                </h2>
                <button
                  type="button"
                  onClick={() => setShowImport(false)}
                  className="text-xs text-slate-500 cursor-pointer"
                >
                  Fermer
                </button>
              </div>
              <p className="text-xs text-slate-600">
                Un verset par ligne au format :{' '}
                <code className="font-mono bg-stone-100 px-1.5 py-0.5 rounded">
                  Référence | Texte biblique | Traduction (optionnel) | Lien avec le thème (optionnel)
                </code>
              </p>
              <textarea
                rows={6}
                required
                value={importRaw}
                onChange={(e) => setImportRaw(e.target.value)}
                placeholder={`Deutéronome 28:8 | L'Éternel ordonnera à la bénédiction d'être avec toi dans tes greniers et dans toutes tes entreprises. | Louis Segond 1910 (LSG) | Bénédiction sur l'héritage et les entreprises\nPsaume 16:6 | Un héritage délicieux m'est échu, une belle possession m'est accordée. | Louis Segond 1910 (LSG) | Reconnaissance de l'héritage divin`}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-xs font-mono"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingBatch}
                  className="px-5 py-2 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer"
                >
                  Importer (statut En attente)
                </button>
              </div>
            </form>
          )}

          {/* Filter & Search Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
              {(
                [
                  ['all', `Tous (${counts.all})`],
                  ['approved', `Approuvés (${counts.approved})`],
                  ['pending', `En attente (${counts.pending})`],
                  ['rejected', `Rejetés (${counts.rejected})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer tabular-nums ${
                    statusFilter === key
                      ? 'bg-white text-[#0B1B3B] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher une référence ou un mot…"
                className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
          </div>

          {/* Verses List */}
          <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
            {filteredVerses.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Aucun verset trouvé pour ce filtre. Utilisez « Ajouter manuellement un verset », «
                Importer une liste » ou « Génération IA des versets ».
              </div>
            ) : (
              filteredVerses.map((v) => {
                const isEditing = editingId === v.id;
                const isBusy = busyVerseId === v.id;

                return (
                  <div key={v.id} className="p-5 space-y-3">
                    {isEditing ? (
                      <div className="space-y-3 bg-stone-50 p-4 rounded-lg border border-stone-200">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <input
                            type="text"
                            value={editRef}
                            onChange={(e) => setEditRef(e.target.value)}
                            className="px-3 py-2 rounded-lg border border-stone-300 text-sm font-semibold bg-white"
                          />
                          <input
                            type="text"
                            value={editTrans}
                            onChange={(e) => setEditTrans(e.target.value)}
                            className="px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                          />
                        </div>
                        <textarea
                          rows={2}
                          value={editText}
                          onChange={(e) => setEditText(e.target.value)}
                          className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                        />
                        <input
                          type="text"
                          value={editRelation}
                          onChange={(e) => setEditRelation(e.target.value)}
                          placeholder="Lien avec le thème"
                          className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 bg-white cursor-pointer"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => saveEdit(v.id)}
                            className="px-4 py-1.5 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold cursor-pointer"
                          >
                            Enregistrer
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                        <div className="space-y-1.5 flex-1">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500">
                            <span className="font-bold text-sm text-[#0B1B3B]">{v.reference}</span>
                            <span>·</span>
                            <span>{v.translation}</span>
                            <span>·</span>
                            <span>
                              Source :{' '}
                              {v.source === 'gemini'
                                ? 'Gemini'
                                : v.source === 'import'
                                  ? 'Import'
                                  : 'Manuel'}
                            </span>
                            <span>·</span>
                            <span
                              className={`font-semibold ${
                                v.status === 'approved'
                                  ? 'text-emerald-700'
                                  : v.status === 'rejected'
                                    ? 'text-red-700'
                                    : 'text-amber-700'
                              }`}
                            >
                              {STATUS_LABELS[v.status]}
                            </span>
                            <span>·</span>
                            <span className="font-mono tabular-nums font-medium text-slate-700">
                              {v.assignedCount || 0} attribution(s)
                            </span>
                          </div>

                          <p className="text-sm text-slate-900 leading-relaxed">« {v.text} »</p>
                          {v.themeRelation && (
                            <p className="text-xs text-slate-600">
                              Relation au thème : {v.themeRelation}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {v.status !== 'approved' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleChangeStatus(v.id, 'approved')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <Check className="w-3.5 h-3.5" />
                              Approuver
                            </button>
                          )}
                          {v.status !== 'rejected' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => handleChangeStatus(v.id, 'rejected')}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
                            >
                              <X className="w-3.5 h-3.5" />
                              Rejeter
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => startEdit(v)}
                            aria-label="Modifier ce verset"
                            className="p-2 rounded-lg border border-stone-200 text-slate-600 hover:bg-stone-50 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDelete(v.id)}
                            aria-label="Supprimer ce verset"
                            className="p-2 rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
