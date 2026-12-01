import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  Image as ImageIcon,
  Info,
  Loader2,
  Lock,
  PauseCircle,
  Plus,
  QrCode,
  RefreshCw,
  Rocket,
  Save,
  Share2,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { StandaloneEditionShell } from '../../components/StandaloneEditionShell';
import {
  BIBLE_TRANSLATIONS,
  DEFAULT_PRIVACY_POLICY_FR,
  MCA_MOTTO,
  MCA_ORGANIZATION_NAME,
  OFFICIAL_MCA_LOGO_URL,
} from '../../constants/mca';
import {
  checkEditionPublicationReadiness,
  EDITION_STATUS_META,
  getStandaloneReceivePath,
  getStandaloneReceiveUrl,
  resolveEditionPublicationStatus,
  validateOfficialPosterFile,
} from '../../lib/editionHelpers';
import {
  createEdition,
  deleteEditionOfficialPosterFile,
  updateEdition,
  uploadEditionOfficialPoster,
} from '../../services/firestoreService';
import {
  Edition,
  EditionPublicationStatus,
  PosterTemplate,
  Verse,
} from '../../types';

interface EditionsAndThemesProps {
  mode: 'editions' | 'themes';
  editions: Edition[];
  templates: PosterTemplate[];
  versesByYear: Record<string, Verse[]>;
  officialLogoUrl?: string;
  organizationName?: string;
  motto?: string;
  privacyPolicyText?: string;
  selectedYear: string;
  onSelectYear: (year: string) => void;
  onGoToVerses?: () => void;
  adminUid: string;
  onChanged: () => Promise<void>;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
}

export function EditionsAndThemesTab({
  mode,
  editions,
  templates,
  versesByYear,
  officialLogoUrl = OFFICIAL_MCA_LOGO_URL,
  organizationName = MCA_ORGANIZATION_NAME,
  motto = MCA_MOTTO,
  privacyPolicyText = DEFAULT_PRIVACY_POLICY_FR,
  selectedYear,
  onSelectYear,
  onGoToVerses,
  adminUid,
  onChanged,
}: EditionsAndThemesProps) {
  const activeEdition = editions.find((e) => e.year === selectedYear) || editions[0] || null;
  const posterInputRef = useRef<HTMLInputElement | null>(null);

  // Create new edition form state (defaults to 'draft' for safe preparation before publication)
  const [showCreate, setShowCreate] = useState(false);
  const [newYear, setNewYear] = useState('2027');
  const [newTitle, setNewTitle] = useState("MON VERSET DE L'ANNÉE 2027");
  const [newTheme, setNewTheme] = useState('');
  const [newBaseRef, setNewBaseRef] = useState('');
  const [newBaseText, setNewBaseText] = useState('');
  const [newBaseTrans, setNewBaseTrans] = useState<string>(BIBLE_TRANSLATIONS[0]);
  const [newTemplateId, setNewTemplateId] = useState(templates[0]?.id || 'mca-classic-square');
  const [creating, setCreating] = useState(false);

  // Edit active edition / theme state
  const [editTitle, setEditTitle] = useState('');
  const [editTheme, setEditTheme] = useState('');
  const [editBaseRef, setEditBaseRef] = useState('');
  const [editBaseText, setEditBaseText] = useState('');
  const [editBaseTrans, setEditBaseTrans] = useState<string>(BIBLE_TRANSLATIONS[0]);
  const [editOrientation, setEditOrientation] = useState('');
  const [editIntro, setEditIntro] = useState('');
  const [editTemplateId, setEditTemplateId] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');

  // Official edition poster local preview-before-save state
  const [pendingPosterFile, setPendingPosterFile] = useState<File | null>(null);
  const [pendingPosterPreviewUrl, setPendingPosterPreviewUrl] = useState<string | null>(null);
  const [posterError, setPosterError] = useState<string | null>(null);
  const [uploadingPoster, setUploadingPoster] = useState(false);
  const [removingPoster, setRemovingPoster] = useState(false);
  const [confirmRemovePoster, setConfirmRemovePoster] = useState(false);

  // Publication & general actions
  const [saving, setSaving] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [copiedYear, setCopiedYear] = useState<string | null>(null);
  const [qrModal, setQrModal] = useState<{ year: string; url: string; dataUrl: string } | null>(
    null
  );
  const [showPublicPreview, setShowPublicPreview] = useState(false);

  // Sync form fields when activeEdition changes
  useEffect(() => {
    if (!activeEdition) return;
    setEditTitle(activeEdition.title);
    setEditTheme(activeEdition.theme);
    setEditBaseRef(activeEdition.baseVerseReference);
    setEditBaseText(activeEdition.baseVerseText);
    setEditBaseTrans(activeEdition.baseVerseTranslation);
    setEditOrientation(activeEdition.spiritualOrientation || '');
    setEditIntro(activeEdition.campaignIntro || '');
    setEditTemplateId(activeEdition.templateId);
    setEditStartDate(activeEdition.startDate || '');
    setEditEndDate(activeEdition.endDate || '');
    // Clear any unsaved poster preview when switching edition year so posters NEVER bleed across years
    setPendingPosterFile(null);
    setPendingPosterPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setPosterError(null);
    setConfirmRemovePoster(false);
  }, [activeEdition?.year, activeEdition?.updatedAt]);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (pendingPosterPreviewUrl) {
        URL.revokeObjectURL(pendingPosterPreviewUrl);
      }
    };
  }, [pendingPosterPreviewUrl]);

  useEffect(() => {
    if (editions.length > 0) {
      const maxYear = Math.max(...editions.map((e) => Number(e.year)));
      const next = String(maxYear + 1);
      setNewYear(next);
      setNewTitle(`MON VERSET DE L'ANNÉE ${next}`);
    }
  }, [editions]);

  const activeVerses = activeEdition ? versesByYear[activeEdition.year] || [] : [];
  const activeApprovedVersesCount = useMemo(
    () => activeVerses.filter((v) => v.status === 'approved').length,
    [activeVerses]
  );

  const activeStatus: EditionPublicationStatus = activeEdition
    ? resolveEditionPublicationStatus(activeEdition)
    : 'draft';

  const readiness = useMemo(() => {
    if (!activeEdition) return null;
    return checkEditionPublicationReadiness(
      {
        theme: editTheme || activeEdition.theme,
        baseVerseReference: editBaseRef || activeEdition.baseVerseReference,
        baseVerseText: editBaseText || activeEdition.baseVerseText,
        officialPosterUrl: activeEdition.officialPosterUrl,
      },
      activeApprovedVersesCount
    );
  }, [activeEdition, editTheme, editBaseRef, editBaseText, activeApprovedVersesCount]);

  // ---------- EDITION CREATION ----------

  const handleCreateEdition = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreating(true);
    try {
      const targetYear = newYear.trim();
      await createEdition(
        {
          year: targetYear,
          title: newTitle.trim(),
          theme: newTheme.trim(),
          baseVerseReference: newBaseRef.trim(),
          baseVerseText: newBaseText.trim(),
          baseVerseTranslation: newBaseTrans,
          spiritualOrientation: '',
          campaignIntro: `Recevez votre verset biblique individuel pour l'année ${targetYear} et téléchargez votre affiche officielle de la Mission de Christ en Action.`,
          templateId: newTemplateId || templates[0]?.id || 'mca-classic-square',
          publicationStatus: 'draft',
          officialPosterUrl: '',
          officialPosterPath: '',
          officialPosterName: '',
          isPublished: false,
          isOpen: false,
          startDate: `${targetYear}-01-01`,
          endDate: `${targetYear}-12-31`,
        },
        adminUid
      );
      await onChanged();
      onSelectYear(targetYear);
      setShowCreate(false);
      setNewTheme('');
      setNewBaseRef('');
      setNewBaseText('');
      setFeedback({
        type: 'ok',
        text: `Édition ${targetYear} créée en statut BROUILLON sans altérer les éditions précédentes ni reprendre aucune affiche d'une autre année. Ajoutez vos versets approuvés et votre affiche officielle avant de la publier.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Erreur lors de la création de l'édition.",
      });
    } finally {
      setCreating(false);
    }
  };

  // ---------- EDITION METADATA SAVE ----------

  const handleSaveEdition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEdition) return;
    setFeedback(null);
    setSaving(true);
    try {
      await updateEdition(activeEdition.year, {
        title: editTitle,
        theme: editTheme,
        baseVerseReference: editBaseRef,
        baseVerseText: editBaseText,
        baseVerseTranslation: editBaseTrans,
        spiritualOrientation: editOrientation,
        campaignIntro: editIntro,
        templateId: editTemplateId,
        startDate: editStartDate,
        endDate: editEndDate,
      });
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Modifications de l'édition ${activeEdition.year} enregistrées dans Firestore.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Erreur d'enregistrement.",
      });
    } finally {
      setSaving(false);
    }
  };

  // ---------- EDITION PUBLICATION STATUS WORKFLOW ----------

  const handleChangePublicationStatus = async (nextStatus: EditionPublicationStatus) => {
    if (!activeEdition) return;
    setFeedback(null);

    if (nextStatus === 'published' && readiness && !readiness.canPublish) {
      setFeedback({
        type: 'err',
        text: `Publication bloquée : ${readiness.missingRequired.join(' ; ')}.`,
      });
      return;
    }

    setUpdatingStatus(true);
    try {
      // Save any pending edits to theme/intro/base verse along with the status transition
      await updateEdition(activeEdition.year, {
        title: editTitle,
        theme: editTheme,
        baseVerseReference: editBaseRef,
        baseVerseText: editBaseText,
        baseVerseTranslation: editBaseTrans,
        spiritualOrientation: editOrientation,
        campaignIntro: editIntro,
        templateId: editTemplateId,
        startDate: editStartDate,
        endDate: editEndDate,
        publicationStatus: nextStatus,
      });
      await onChanged();

      const statusMessages: Record<EditionPublicationStatus, string> = {
        published: `Édition ${activeEdition.year} PUBLIÉE. Le lien public permanent ${getStandaloneReceivePath(activeEdition.year)} est maintenant actif pour les fidèles.`,
        in_review: `Édition ${activeEdition.year} placée EN VALIDATION. Le lien public est temporairement désactivé.`,
        closed: `Édition ${activeEdition.year} CLÔTURÉE. Le lien public affiche désormais le message officiel de fin d'inscriptions.`,
        draft: `Édition ${activeEdition.year} replacée en BROUILLON. Le lien public est inaccessible aux participants.`,
      };
      setFeedback({ type: 'ok', text: statusMessages[nextStatus] });
    } catch (err) {
      setFeedback({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : "Impossible de mettre à jour le statut de publication de l'édition.",
      });
    } finally {
      setUpdatingStatus(false);
    }
  };

  // ---------- OFFICIAL EDITION POSTER MANAGEMENT ----------

  const handleSelectPosterFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so re-selecting the same file after cancel works cleanly
    e.target.value = '';
    if (!file) return;

    setPosterError(null);
    setConfirmRemovePoster(false);

    const validation = validateOfficialPosterFile(file);
    if (!validation.valid) {
      setPosterError(validation.error || 'Format de fichier non valide.');
      return;
    }

    if (pendingPosterPreviewUrl) {
      URL.revokeObjectURL(pendingPosterPreviewUrl);
    }
    const previewUrl = URL.createObjectURL(file);
    setPendingPosterFile(file);
    setPendingPosterPreviewUrl(previewUrl);
  };

  const handleCancelPendingPoster = () => {
    if (pendingPosterPreviewUrl) {
      URL.revokeObjectURL(pendingPosterPreviewUrl);
    }
    setPendingPosterFile(null);
    setPendingPosterPreviewUrl(null);
    setPosterError(null);
  };

  const handleConfirmSavePoster = async () => {
    if (!activeEdition || !pendingPosterFile) return;
    setPosterError(null);
    setFeedback(null);
    setUploadingPoster(true);

    const previousStoragePath = activeEdition.officialPosterPath;
    try {
      const uploaded = await uploadEditionOfficialPoster(activeEdition.year, pendingPosterFile);
      await updateEdition(activeEdition.year, {
        officialPosterUrl: uploaded.url,
        officialPosterPath: uploaded.path,
        officialPosterName: uploaded.fileName,
      });

      // Clean up old poster file in Storage only AFTER Firestore points to the new poster
      if (previousStoragePath && previousStoragePath !== uploaded.path) {
        await deleteEditionOfficialPosterFile(previousStoragePath);
      }

      handleCancelPendingPoster();
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Affiche officielle de l'édition ${activeEdition.year} enregistrée avec succès.`,
      });
    } catch (err) {
      setPosterError(
        err instanceof Error
          ? err.message
          : "Échec de l'enregistrement de l'affiche officielle dans Firebase Storage."
      );
    } finally {
      setUploadingPoster(false);
    }
  };

  const handleDeletePoster = async () => {
    if (!activeEdition) return;
    setPosterError(null);
    setFeedback(null);
    setRemovingPoster(true);

    const oldPath = activeEdition.officialPosterPath;
    try {
      await updateEdition(activeEdition.year, {
        officialPosterUrl: '',
        officialPosterPath: '',
        officialPosterName: '',
      });
      if (oldPath) {
        await deleteEditionOfficialPosterFile(oldPath);
      }
      setConfirmRemovePoster(false);
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Affiche officielle de l'édition ${activeEdition.year} supprimée. L'en-tête institutionnel MCA sera affiché à la place.`,
      });
    } catch (err) {
      setPosterError(
        err instanceof Error ? err.message : "Impossible de supprimer l'affiche officielle."
      );
    } finally {
      setRemovingPoster(false);
    }
  };

  // ---------- LINK COPYING & QR CODE FOR /recevoir/:year ----------

  const handleCopyUrl = async (year: string) => {
    try {
      await navigator.clipboard.writeText(getStandaloneReceiveUrl(year));
      setCopiedYear(year);
      setTimeout(() => setCopiedYear(null), 2000);
    } catch {
      // Ignore clipboard API refusal
    }
  };

  const handleShowQr = async (year: string) => {
    const url = getStandaloneReceiveUrl(year);
    const dataUrl = await QRCode.toDataURL(url, {
      width: 512,
      margin: 2,
      color: { dark: '#0B1B3B', light: '#FFFFFF' },
    });
    setQrModal({ year, url, dataUrl });
  };

  const handleDownloadQr = () => {
    if (!qrModal) return;
    const a = document.createElement('a');
    a.href = qrModal.dataUrl;
    a.download = `MCA-QRCode-Recevoir-${qrModal.year}.png`;
    a.click();
  };

  const previewPosterUrl = pendingPosterPreviewUrl || activeEdition?.officialPosterUrl || '';

  return (
    <div className="space-y-8">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B]">
            {mode === 'editions'
              ? 'Gestion des années, affiches officielles et liens publics'
              : 'Gestion des thèmes et versets de base'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            {mode === 'editions'
              ? 'Préparez chaque édition annuelle, importez son affiche officielle, prévisualisez et publiez son lien public indépendant /recevoir/{année}.'
              : "Définissez le thème officiel, le verset de base (distinct des versets individuels) et l'orientation spirituelle."}
          </p>
        </div>

        <div className="flex items-center gap-3">
          {mode === 'editions' && (
            <button
              type="button"
              onClick={() => setShowCreate((prev) => !prev)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 text-[#E6C767]" />
              Nouvelle édition annuelle
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3.5 text-sm border flex items-start gap-2.5 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
          ) : (
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* Create New Edition Form */}
      {mode === 'editions' && showCreate && (
        <form
          onSubmit={handleCreateEdition}
          className="bg-white border border-[#D4AF37] rounded-xl p-6 space-y-5 shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-stone-200 pb-3">
            <div>
              <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                Créer une nouvelle édition annuelle
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Créée en statut BROUILLON sans affiche reprise des années précédentes, afin de
                préparer thème, versets et affiche officielle avant publication.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Annuler
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Année (4 chiffres)
              </label>
              <input
                type="text"
                required
                pattern="[0-9]{4}"
                maxLength={4}
                value={newYear}
                onChange={(e) => {
                  setNewYear(e.target.value);
                  setNewTitle(`MON VERSET DE L'ANNÉE ${e.target.value}`);
                }}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm font-mono"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Titre de l&apos;édition
              </label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Thème officiel de l&apos;année
            </label>
            <input
              type="text"
              required
              placeholder="Ex. : ANNÉE DE LA FÉCONDITÉ ET DE LA CONSOLIDATION"
              value={newTheme}
              onChange={(e) => setNewTheme(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Référence du verset de base
              </label>
              <input
                type="text"
                required
                placeholder="Ex. : Psaume 1:3"
                value={newBaseRef}
                onChange={(e) => setNewBaseRef(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Traduction biblique
              </label>
              <select
                value={newBaseTrans}
                onChange={(e) => setNewBaseTrans(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm bg-white"
              >
                {BIBLE_TRANSLATIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Modèle d&apos;affiche personnalisée (participant)
              </label>
              <select
                value={newTemplateId}
                onChange={(e) => setNewTemplateId(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm bg-white"
              >
                {templates.map((tpl) => (
                  <option key={tpl.id} value={tpl.id}>
                    {tpl.name} ({tpl.format})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Texte exact du verset de base
            </label>
            <textarea
              required
              rows={2}
              value={newBaseText}
              onChange={(e) => setNewBaseText(e.target.value)}
              placeholder="Saisissez le texte biblique exact du verset de base de l'année…"
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={creating}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {creating && <Loader2 className="w-4 h-4 animate-spin" />}
              Créer l&apos;édition {newYear} (Brouillon)
            </button>
          </div>
        </form>
      )}

      {/* Editions Overview Cards (All Historical & Active Years) */}
      {mode === 'editions' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {editions.map((ed) => {
            const status = resolveEditionPublicationStatus(ed);
            const meta = EDITION_STATUS_META[status];
            const url = getStandaloneReceiveUrl(ed.year);
            const approvedCount = (versesByYear[ed.year] || []).filter(
              (v) => v.status === 'approved'
            ).length;
            const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(
              `${ed.title} – ${ed.theme}\nRecevez votre verset de l'année ${ed.year} : ${url}`
            )}`;
            const facebookUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
              url
            )}`;
            const isSelected = ed.year === selectedYear;

            return (
              <div
                key={ed.year}
                className={`bg-white rounded-xl p-6 border transition-colors ${
                  isSelected ? 'border-[#B88A1E] ring-1 ring-[#B88A1E]/25' : 'border-stone-200'
                }`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-4 min-w-0 flex-1">
                    {/* Per-year official poster mini preview (natural ratio) */}
                    <div className="w-16 h-20 rounded-lg border border-stone-200 bg-[#FAF9F6] shrink-0 flex items-center justify-center overflow-hidden p-1">
                      {ed.officialPosterUrl ? (
                        <img
                          src={ed.officialPosterUrl}
                          alt={`Affiche officielle ${ed.year}`}
                          referrerPolicy="no-referrer"
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <ImageIcon className="w-5 h-5 text-stone-300" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-[#0B1B3B] tabular-nums">
                          Édition {ed.year}
                        </span>
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded border text-[10px] font-bold tracking-wider uppercase ${meta.badgeClass}`}
                        >
                          {meta.label}
                        </span>
                      </div>
                      <h3 className="font-editorial text-lg font-bold text-[#0B1B3B] mt-1 leading-snug truncate">
                        {ed.title}
                      </h3>
                      <p className="text-xs text-slate-700 mt-0.5 line-clamp-2">{ed.theme}</p>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 mt-2">
                        <span>
                          Base : <strong className="text-slate-700">{ed.baseVerseReference}</strong>
                        </span>
                        <span>·</span>
                        <span>
                          <strong className="text-slate-700">{approvedCount}</strong> verset
                          {approvedCount > 1 ? 's' : ''} approuvé{approvedCount > 1 ? 's' : ''}
                        </span>
                        <span>·</span>
                        <span
                          className={
                            ed.officialPosterUrl
                              ? 'text-emerald-700 font-medium'
                              : 'text-amber-700'
                          }
                        >
                          {ed.officialPosterUrl ? 'Affiche officielle ajoutée' : 'Sans affiche'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSelectYear(ed.year)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                      isSelected
                        ? 'bg-[#0B1B3B] text-white'
                        : 'border border-stone-300 text-slate-700 hover:bg-stone-50'
                    }`}
                  >
                    {isSelected ? 'Sélectionnée' : 'Gérer'}
                  </button>
                </div>

                {/* Standalone Permanent Public Link Toolbar */}
                <div className="mt-5 pt-4 border-t border-stone-100 space-y-3">
                  <div className="flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-semibold text-slate-700">
                      Lien public indépendant (RECEVOIR MON VERSET)
                    </span>
                    <span className="font-mono text-[#9A7214]">
                      {getStandaloneReceivePath(ed.year)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={url}
                      className="flex-1 font-mono text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-slate-700"
                    />
                    <button
                      type="button"
                      onClick={() => handleCopyUrl(ed.year)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                    >
                      {copiedYear === ed.year ? (
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      {copiedYear === ed.year ? 'Copié' : 'Copier'}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <a
                      href={url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-medium text-slate-800"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Ouvrir le lien
                    </a>
                    <button
                      type="button"
                      onClick={() => handleShowQr(ed.year)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-100 hover:bg-stone-200 text-xs font-medium text-slate-800 cursor-pointer"
                    >
                      <QrCode className="w-3.5 h-3.5" />
                      QR Code
                    </button>
                    {status === 'published' && (
                      <>
                        <a
                          href={whatsappUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-xs font-medium text-emerald-800 border border-emerald-200"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          WhatsApp
                        </a>
                        <a
                          href={facebookUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-xs font-medium text-blue-800 border border-blue-200"
                        >
                          <Share2 className="w-3.5 h-3.5" />
                          Facebook
                        </a>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Publication Control Panel & Official Edition Poster Section (in Editions mode) */}
      {mode === 'editions' && activeEdition && readiness && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
          {/* LEFT: AFFICHE OFFICIELLE DE L'ÉDITION */}
          <section className="xl:col-span-6 bg-white border border-[#D4AF37]/60 rounded-xl p-6 space-y-5 shadow-sm">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-stone-200">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#9A7214]">
                  Identité visuelle de la campagne {activeEdition.year}
                </p>
                <h2 className="font-editorial text-xl font-bold text-[#0B1B3B] mt-0.5">
                  Affiche officielle de l&apos;édition {activeEdition.year}
                </h2>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-1 rounded-md border border-stone-200 bg-stone-50 text-slate-600 whitespace-nowrap">
                PNG · JPG · JPEG
              </span>
            </div>

            <div className="bg-[#FAF9F6] border border-stone-200 rounded-lg p-3.5 text-xs text-slate-600 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[#9A7214] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p>
                  Cette affiche s&apos;affiche automatiquement en en-tête de la page publique{' '}
                  <strong className="font-mono text-[#0B1B3B]">
                    /recevoir/{activeEdition.year}
                  </strong>{' '}
                  dans ses proportions d&apos;origine (sans recadrage ni déformation).
                </p>
                <p className="text-[11px] text-slate-500">
                  Elle est strictement dédiée à l&apos;édition {activeEdition.year} et reste
                  distincte de l&apos;affiche personnalisée générée pour chaque fidèle.
                </p>
              </div>
            </div>

            {/* Hidden File Picker (mobile & desktop friendly, strictly PNG/JPG/JPEG) */}
            <input
              ref={posterInputRef}
              type="file"
              accept=".png,.jpg,.jpeg,image/png,image/jpeg"
              onChange={handleSelectPosterFile}
              className="hidden"
            />

            {posterError && (
              <div className="rounded-lg p-3.5 text-xs bg-red-50 border border-red-200 text-red-800 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{posterError}</span>
              </div>
            )}

            {/* Case 1: Pending new poster preview BEFORE saving */}
            {pendingPosterFile && pendingPosterPreviewUrl ? (
              <div className="space-y-4 border border-[#B88A1E] bg-amber-50/40 rounded-xl p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#9A7214]">
                    Aperçu avant enregistrement
                  </span>
                  <span className="text-[11px] font-mono text-slate-600 truncate max-w-[60%]">
                    {pendingPosterFile.name} ({formatBytes(pendingPosterFile.size)})
                  </span>
                </div>

                <div className="bg-white border border-stone-200 rounded-lg p-2 flex items-center justify-center">
                  <img
                    src={pendingPosterPreviewUrl}
                    alt="Aperçu de la nouvelle affiche officielle"
                    className="w-full h-auto max-h-80 object-contain mx-auto block"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2.5">
                  <button
                    type="button"
                    onClick={handleCancelPendingPoster}
                    disabled={uploadingPoster}
                    className="px-4 py-2 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-slate-700 hover:bg-stone-50 cursor-pointer disabled:opacity-50"
                  >
                    Annuler
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleConfirmSavePoster()}
                    disabled={uploadingPoster}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {uploadingPoster ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#E6C767]" />
                        Téléversement en cours…
                      </>
                    ) : (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#E6C767]" />
                        Enregistrer cette affiche
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : activeEdition.officialPosterUrl ? (
              /* Case 2: Existing official poster saved for this edition */
              <div className="space-y-4">
                <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-3 flex items-center justify-center">
                  <img
                    src={activeEdition.officialPosterUrl}
                    alt={`Affiche officielle de l'édition ${activeEdition.year}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-80 object-contain mx-auto block rounded"
                  />
                </div>

                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 min-w-0">
                    <p className="font-semibold text-slate-800 truncate">
                      {activeEdition.officialPosterName || `Affiche officielle ${activeEdition.year}`}
                    </p>
                    <p className="text-[11px] text-emerald-700">
                      Active sur /recevoir/{activeEdition.year}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => posterInputRef.current?.click()}
                      disabled={removingPoster}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-[#0B1B3B] cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Remplacer l&apos;affiche
                    </button>

                    {!confirmRemovePoster ? (
                      <button
                        type="button"
                        onClick={() => setConfirmRemovePoster(true)}
                        disabled={removingPoster}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-red-200 hover:bg-red-50 text-xs font-semibold text-red-700 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Supprimer
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        <span className="text-[11px] font-semibold text-red-800">Confirmer ?</span>
                        <button
                          type="button"
                          onClick={() => void handleDeletePoster()}
                          disabled={removingPoster}
                          className="px-2 py-1 rounded bg-red-700 text-white text-[11px] font-semibold cursor-pointer disabled:opacity-60"
                        >
                          {removingPoster ? '…' : 'Oui'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRemovePoster(false)}
                          disabled={removingPoster}
                          className="px-2 py-1 rounded bg-white border border-stone-300 text-[11px] font-semibold text-slate-700 cursor-pointer"
                        >
                          Non
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              /* Case 3: No official poster yet for this edition */
              <div className="border-2 border-dashed border-stone-300 rounded-xl p-7 text-center bg-[#FAF9F6] space-y-3">
                <div className="w-12 h-12 rounded-full bg-white border border-stone-200 flex items-center justify-center mx-auto text-[#9A7214]">
                  <Upload className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-semibold text-[#0B1B3B]">
                    Aucune affiche officielle importée pour {activeEdition.year}
                  </p>
                  <p className="text-xs text-slate-500 max-w-sm mx-auto">
                    Importez l&apos;affiche officielle depuis votre téléphone ou votre ordinateur
                    (PNG, JPG ou JPEG, max. 8 Mo). Sans affiche, un en-tête institutionnel avec le
                    logo officiel MCA sera affiché.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => posterInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer"
                >
                  <Upload className="w-4 h-4 text-[#E6C767]" />
                  Importer l&apos;affiche officielle
                </button>
              </div>
            )}
          </section>

          {/* RIGHT: PUBLICATION WORKFLOW, CHECKLIST & PREVIEW */}
          <section className="xl:col-span-6 bg-white border border-stone-200 rounded-xl p-6 space-y-5 shadow-sm">
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-stone-200">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-[0.15em] text-[#9A7214]">
                  Workflow de mise en ligne
                </p>
                <h2 className="font-editorial text-xl font-bold text-[#0B1B3B] mt-0.5">
                  Publication de l&apos;édition {activeEdition.year}
                </h2>
              </div>
              <span
                className={`inline-flex items-center px-3 py-1 rounded-md border text-xs font-bold tracking-wider uppercase ${EDITION_STATUS_META[activeStatus].badgeClass}`}
              >
                {EDITION_STATUS_META[activeStatus].label}
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {EDITION_STATUS_META[activeStatus].description}
            </p>

            {/* Pre-publication checklist */}
            <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-4 space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Vérification avant publication
              </p>

              <ul className="space-y-2 text-xs">
                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    {readiness.checks.hasTheme ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    Thème annuel officiel défini
                  </span>
                  <span className="text-[11px] text-slate-400">Obligatoire</span>
                </li>

                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    {readiness.checks.hasBaseVerseRef && readiness.checks.hasBaseVerseText ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    Verset biblique de base complet
                  </span>
                  <span className="text-[11px] text-slate-400">Obligatoire</span>
                </li>

                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    {readiness.checks.hasApprovedVerses ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-red-500 shrink-0" />
                    )}
                    Versets complémentaires approuvés ({readiness.approvedVersesCount})
                  </span>
                  {!readiness.checks.hasApprovedVerses && onGoToVerses ? (
                    <button
                      type="button"
                      onClick={onGoToVerses}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0B1B3B] underline hover:text-[#9A7214] cursor-pointer"
                    >
                      <BookOpen className="w-3 h-3" />
                      Valider des versets
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-400">Obligatoire</span>
                  )}
                </li>

                <li className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 text-slate-700">
                    {readiness.checks.hasOfficialPoster ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
                    )}
                    Affiche officielle de l&apos;édition {activeEdition.year}
                  </span>
                  <span className="text-[11px] text-amber-700 font-medium">
                    {readiness.checks.hasOfficialPoster ? 'Importée' : 'Recommandée'}
                  </span>
                </li>
              </ul>

              {!readiness.checks.hasOfficialPoster && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 mt-2">
                  Conseil : l&apos;affiche officielle est recommandée pour habiller la page publique,
                  mais son absence ne bloque pas la publication (un en-tête officiel MCA sera
                  affiché).
                </p>
              )}
            </div>

            {/* Action buttons */}
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowPublicPreview(true)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-[#0B1B3B] cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#9A7214]" />
                  Aperçu de la page publique
                </button>

                <button
                  type="button"
                  disabled={updatingStatus || !readiness.canPublish || activeStatus === 'published'}
                  onClick={() => void handleChangePublicationStatus('published')}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 border border-[#B88A1E]"
                >
                  {updatingStatus ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#E6C767]" />
                  ) : (
                    <Rocket className="w-4 h-4 text-[#E6C767]" />
                  )}
                  {activeStatus === 'published' ? 'Édition publiée' : "Publier l'édition"}
                </button>
              </div>

              {/* Secondary status transitions */}
              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100">
                <span className="text-[11px] font-semibold text-slate-500 mr-1">
                  Autres états :
                </span>
                {activeStatus !== 'in_review' && (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleChangePublicationStatus('in_review')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-900 cursor-pointer disabled:opacity-50"
                  >
                    <PauseCircle className="w-3.5 h-3.5" />
                    Désactiver temporairement (En validation)
                  </button>
                )}
                {activeStatus !== 'closed' && (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleChangePublicationStatus('closed')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-800 cursor-pointer disabled:opacity-50"
                  >
                    <Lock className="w-3.5 h-3.5" />
                    Clôturer l&apos;édition
                  </button>
                )}
                {activeStatus !== 'draft' && (
                  <button
                    type="button"
                    disabled={updatingStatus}
                    onClick={() => void handleChangePublicationStatus('draft')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
                  >
                    Repasser en brouillon
                  </button>
                )}
              </div>
            </div>

            {/* Active edition permanent link */}
            <div className="pt-3 border-t border-stone-100 space-y-2">
              <p className="text-[11px] font-semibold text-slate-600">
                Lien permanent de réception pour l&apos;édition {activeEdition.year} :
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={getStandaloneReceiveUrl(activeEdition.year)}
                  className="flex-1 font-mono text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => handleCopyUrl(activeEdition.year)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  {copiedYear === activeEdition.year ? (
                    <Check className="w-3.5 h-3.5 text-emerald-700" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  {copiedYear === activeEdition.year ? 'Copié' : 'Copier'}
                </button>
                <button
                  type="button"
                  onClick={() => handleShowQr(activeEdition.year)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-slate-700 cursor-pointer"
                  title="Afficher le QR Code"
                >
                  <QrCode className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* Selected Edition / Theme Editor Form */}
      {activeEdition && (
        <form
          onSubmit={handleSaveEdition}
          className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-stone-200">
            <div>
              <h2 className="font-editorial text-xl font-bold text-[#0B1B3B]">
                {mode === 'editions'
                  ? `Contenu et paramètres de l'édition ${activeEdition.year}`
                  : `Thème spirituel et verset de base — Édition ${activeEdition.year}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Rappel : le verset de base porte la vision annuelle et n&apos;est jamais distribué
                automatiquement comme verset individuel.
              </p>
            </div>
            {editions.length > 1 && (
              <select
                value={selectedYear}
                onChange={(e) => onSelectYear(e.target.value)}
                className="px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white font-medium"
              >
                {editions.map((ed) => (
                  <option key={ed.year} value={ed.year}>
                    Édition {ed.year} ({EDITION_STATUS_META[resolveEditionPublicationStatus(ed)].shortLabel})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Titre de l&apos;édition
              </label>
              <input
                type="text"
                required
                value={editTitle}
                onChange={(e) => setEditTitle(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Thème annuel officiel
              </label>
              <input
                type="text"
                required
                value={editTheme}
                onChange={(e) => setEditTheme(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Verset biblique de base (Référence)
              </label>
              <input
                type="text"
                required
                value={editBaseRef}
                onChange={(e) => setEditBaseRef(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Traduction biblique
              </label>
              <select
                value={editBaseTrans}
                onChange={(e) => setEditBaseTrans(e.target.value)}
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

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Texte exact du verset de base
            </label>
            <textarea
              rows={3}
              required
              value={editBaseText}
              onChange={(e) => setEditBaseText(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Orientation / Explication spirituelle du thème
              </label>
              <textarea
                rows={4}
                value={editOrientation}
                onChange={(e) => setEditOrientation(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Courte présentation affichée sur la page publique
              </label>
              <textarea
                rows={4}
                value={editIntro}
                onChange={(e) => setEditIntro(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>
          </div>

          {mode === 'editions' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-4 border-t border-stone-100">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Modèle d&apos;affiche personnalisée (participant)
                </label>
                <select
                  value={editTemplateId}
                  onChange={(e) => setEditTemplateId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm bg-white"
                >
                  {templates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name} ({tpl.format})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Date d&apos;ouverture
                </label>
                <input
                  type="date"
                  value={editStartDate}
                  onChange={(e) => setEditStartDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Date de clôture
                </label>
                <input
                  type="date"
                  value={editEndDate}
                  onChange={(e) => setEditEndDate(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm font-mono"
                />
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Enregistrer les modifications
            </button>
          </div>
        </form>
      )}

      {/* Live Pre-Publication Preview Modal */}
      {showPublicPreview && activeEdition && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-3 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="public-preview-modal-title"
        >
          <div className="bg-white border border-stone-300 rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-3.5 bg-[#0B1B3B] text-white flex items-center justify-between gap-4 shrink-0">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-[#E6C767]">
                  Aperçu administrateur avant publication
                </p>
                <h3
                  id="public-preview-modal-title"
                  className="text-sm font-semibold truncate mt-0.5"
                >
                  Page publique indépendante : {getStandaloneReceivePath(activeEdition.year)}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPublicPreview(false)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
                Fermer l&apos;aperçu
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-[#FAF9F6]">
              <StandaloneEditionShell
                edition={{
                  year: activeEdition.year,
                  title: editTitle || activeEdition.title,
                  theme: editTheme || activeEdition.theme,
                  baseVerseReference: editBaseRef || activeEdition.baseVerseReference,
                  baseVerseText: editBaseText || activeEdition.baseVerseText,
                  baseVerseTranslation: editBaseTrans || activeEdition.baseVerseTranslation,
                  campaignIntro: editIntro,
                  officialPosterUrl: previewPosterUrl,
                  publicationStatus: 'published',
                  isPublished: true,
                  isOpen: true,
                  startDate: editStartDate,
                  endDate: editEndDate,
                }}
                logoUrl={officialLogoUrl}
                organizationName={organizationName}
                motto={motto}
                privacyPolicyText={privacyPolicyText}
                previewMode
              />
            </div>
          </div>
        </div>
      )}

      {/* QR Code Modal (points to /recevoir/:year) */}
      {qrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-xl max-w-sm w-full p-6 text-center space-y-4">
            <h3 className="font-editorial text-xl font-bold text-[#0B1B3B]">
              QR Code — Édition {qrModal.year}
            </h3>
            <p className="text-xs text-slate-500 break-all font-mono">{qrModal.url}</p>
            <img
              src={qrModal.dataUrl}
              alt={`QR Code pour /recevoir/${qrModal.year}`}
              className="w-60 h-60 mx-auto border border-stone-200 rounded-lg"
            />
            <div className="flex items-center justify-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleDownloadQr}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Télécharger PNG
              </button>
              <button
                type="button"
                onClick={() => setQrModal(null)}
                className="px-4 py-2 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 hover:bg-stone-50 cursor-pointer"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
