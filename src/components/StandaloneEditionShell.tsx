import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  KeyRound,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  DEFAULT_PRIVACY_POLICY_FR,
  MCA_MOTTO,
  MCA_ORGANIZATION_NAME,
  OFFICIAL_MCA_LOGO_URL,
} from '../constants/mca';
import { isEditionOutsideDateWindow, resolveEditionPublicationStatus } from '../lib/editionHelpers';
import { Edition, PersonalLink } from '../types';
import { VerseRecoveryCard } from './VerseRecoveryCard';

export interface StandaloneEditionFormValues {
  fullName: string;
  email: string;
  privacyAccepted: boolean;
  recoveryCode: string;
  websiteHoneypot: string;
}

interface StandaloneEditionShellProps {
  edition: Pick<
    Edition,
    | 'year'
    | 'title'
    | 'theme'
    | 'baseVerseReference'
    | 'baseVerseText'
    | 'baseVerseTranslation'
    | 'campaignIntro'
    | 'officialPosterUrl'
    | 'publicationStatus'
    | 'isPublished'
    | 'isOpen'
    | 'startDate'
    | 'endDate'
  >;
  logoUrl?: string;
  organizationName?: string;
  motto?: string;
  privacyPolicyText?: string;
  /** When true (admin preview mode), renders the active published form layout in non-submitting preview mode */
  previewMode?: boolean;
  submitting?: boolean;
  errorMsg?: string | null;
  alreadyRegistered?: boolean;
  onSubmit?: (values: StandaloneEditionFormValues) => Promise<void> | void;
  onRecovered?: (personalLink: PersonalLink) => void;
  onResetAlreadyRegistered?: () => void;
}

/**
 * Isolated standalone public reception layout for `/recevoir/:year`.
 * Contains ZERO main site header, ZERO main footer, ZERO navigation links to `/`, `/admin`, or other modules.
 * Also reused inside the Admin "Aperçu avant publication" modal for pixel-accurate pre-flight verification.
 */
export function StandaloneEditionShell({
  edition,
  logoUrl = OFFICIAL_MCA_LOGO_URL,
  organizationName = MCA_ORGANIZATION_NAME,
  motto = MCA_MOTTO,
  privacyPolicyText = DEFAULT_PRIVACY_POLICY_FR,
  previewMode = false,
  submitting = false,
  errorMsg = null,
  alreadyRegistered = false,
  onSubmit,
  onRecovered,
  onResetAlreadyRegistered,
}: StandaloneEditionShellProps) {
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');
  const [localValidationError, setLocalValidationError] = useState<string | null>(null);
  const [showPrivacyModal, setShowPrivacyModal] = useState(false);
  const [showClosedRecovery, setShowClosedRecovery] = useState(false);

  const effectiveStatus = previewMode ? 'published' : resolveEditionPublicationStatus(edition);
  const dateWindow = previewMode
    ? { outside: false as const }
    : isEditionOutsideDateWindow(edition);

  const hasOfficialPoster = Boolean(
    edition.officialPosterUrl && edition.officialPosterUrl.trim().length > 0
  );

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (previewMode) return;
    setLocalValidationError(null);

    if (fullName.trim().length < 2) {
      setLocalValidationError('Veuillez renseigner votre nom et prénoms.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setLocalValidationError('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    const cleanCode = recoveryCode.trim();
    if (cleanCode.length > 0 && (cleanCode.length < 4 || cleanCode.length > 24)) {
      setLocalValidationError(
        'Le code personnel de récupération doit contenir entre 4 et 24 caractères (ou être laissé vide).'
      );
      return;
    }
    if (!privacyAccepted) {
      setLocalValidationError('Veuillez accepter la politique de confidentialité pour continuer.');
      return;
    }

    if (onSubmit) {
      await onSubmit({
        fullName,
        email,
        privacyAccepted,
        recoveryCode: cleanCode,
        websiteHoneypot,
      });
    }
  };

  const displayedError = localValidationError || (alreadyRegistered ? null : errorMsg);

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-950 flex flex-col">
      {/* Subtle institutional MCA gold accent bar (no menu, no navigation) */}
      <div className="h-1.5 w-full bg-gradient-to-r from-[#0B1B3B] via-[#C59B27] to-[#0B1B3B]" />

      <main className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-7 sm:py-11 flex flex-col justify-center">
        {/* 1. OFFICIAL EDITION POSTER (OR ELEGANT MCA LOGO FALLBACK IF ABSENT) */}
        <section className="space-y-6">
          {hasOfficialPoster ? (
            <div className="bg-white border border-[#D4AF37]/50 rounded-2xl overflow-hidden shadow-sm">
              <div className="w-full flex items-center justify-center bg-white">
                <img
                  src={edition.officialPosterUrl}
                  alt={`Affiche officielle de l'édition ${edition.year} – ${edition.theme}`}
                  referrerPolicy="no-referrer"
                  className="w-full h-auto max-h-[78vh] object-contain mx-auto block"
                />
              </div>
            </div>
          ) : (
            <header className="bg-white border border-[#D4AF37]/60 rounded-2xl px-6 py-8 sm:px-10 sm:py-10 text-center shadow-sm">
              <img
                src={logoUrl}
                alt="Logo officiel de la Mission de Christ en Action (MCA)"
                referrerPolicy="no-referrer"
                className="h-24 sm:h-28 w-auto object-contain mx-auto"
              />
              <p className="mt-4 text-[11px] font-bold tracking-[0.2em] uppercase text-[#9A7214]">
                {organizationName}
              </p>
              <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B] mt-2 leading-tight">
                {edition.title || `MON VERSET DE L'ANNÉE ${edition.year}`}
              </h1>
            </header>
          )}

          {/* 2. ANNUAL THEME & 3. SHORT PRESENTATION */}
          <section className="bg-white border border-stone-200 rounded-2xl px-6 py-7 sm:px-9 sm:py-8 text-center shadow-sm space-y-4">
            <div className="space-y-2">
              <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#9A7214]">
                Édition {edition.year} · Thème annuel officiel
              </p>
              {hasOfficialPoster ? (
                <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B] leading-snug">
                  {edition.theme}
                </h1>
              ) : (
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#0B1B3B] leading-snug">
                  {edition.theme}
                </h2>
              )}
            </div>

            {edition.baseVerseReference && edition.baseVerseText && (
              <div className="bg-[#FAF9F6] border border-[#D4AF37]/40 rounded-xl px-5 py-4 text-center max-w-xl mx-auto">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#9A7214]">
                  Verset de base de l&apos;année
                </p>
                <blockquote className="font-editorial italic text-base sm:text-lg text-slate-900 mt-1.5 leading-relaxed">
                  « {edition.baseVerseText} »
                </blockquote>
                <p className="text-xs font-bold text-[#0B1B3B] mt-2">
                  {edition.baseVerseReference}
                  {edition.baseVerseTranslation ? (
                    <span className="font-normal text-slate-500">
                      {' '}
                      ({edition.baseVerseTranslation})
                    </span>
                  ) : null}
                </p>
              </div>
            )}

            <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-xl mx-auto">
              {edition.campaignIntro?.trim() ||
                `Recevez individuellement votre verset biblique pour l'année ${edition.year}, en harmonie avec la vision annuelle de la Mission de Christ en Action, et téléchargez immédiatement votre affiche personnalisée.`}
            </p>
          </section>

          {/* 4. CLOSED MESSAGE OR REGISTRATION FORM + 5. RECEVOIR MON VERSET CTA */}
          {effectiveStatus === 'closed' || dateWindow.outside ? (
            <section className="bg-white border border-amber-200 rounded-2xl px-6 py-8 sm:px-9 text-center shadow-sm space-y-3">
              <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center mx-auto">
                <CalendarClock className="w-6 h-6" />
              </div>
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#0B1B3B]">
                {dateWindow.reason === 'before_start'
                  ? `Ouverture prochaine — Édition ${edition.year}`
                  : `Inscriptions clôturées — Édition ${edition.year}`}
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed max-w-lg mx-auto">
                {dateWindow.reason === 'before_start' && edition.startDate
                  ? `La réception des versets pour l'édition ${edition.year} ouvrira le ${edition.startDate}.`
                  : `Les inscriptions pour l'édition ${edition.year} de « Mon Verset de l'Année » sont désormais terminées.`}
              </p>
              <p className="text-xs text-slate-500 max-w-md mx-auto pt-1">
                Si vous avez déjà reçu votre verset pour cette édition, utilisez votre lien
                personnel sécurisé ou retrouvez votre résultat ci-dessous.
              </p>
              {!previewMode && onRecovered && dateWindow.reason !== 'before_start' && (
                <div className="pt-3 max-w-lg mx-auto">
                  {!showClosedRecovery ? (
                    <button
                      type="button"
                      onClick={() => setShowClosedRecovery(true)}
                      className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#9A7214] hover:bg-[#7F5D0E] text-white text-xs font-bold tracking-[0.1em] uppercase transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                      REVOIR MON VERSET
                    </button>
                  ) : (
                    <VerseRecoveryCard
                      editionYear={edition.year}
                      email=""
                      allowEditEmail
                      startExpanded
                      onRecovered={onRecovered}
                    />
                  )}
                </div>
              )}
            </section>
          ) : (
            <section className="bg-white border border-[#D4AF37]/70 rounded-2xl px-6 py-7 sm:px-9 sm:py-8 shadow-sm">
              <div className="pb-5 border-b border-stone-200 text-center sm:text-left">
                <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#9A7214]">
                  Tirage individuel · Édition {edition.year}
                </p>
                <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#0B1B3B] mt-1">
                  Recevez votre verset de l&apos;année {edition.year}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-1">
                  Renseignez vos informations ci-dessous pour découvrir immédiatement votre verset
                  individuel et télécharger votre affiche officielle personnalisée.
                </p>
              </div>

              <form onSubmit={handleFormSubmit} className="mt-6 space-y-5" noValidate>
                {/* Hidden anti-bot honeypot */}
                <div className="hidden" aria-hidden="true">
                  <label htmlFor="standalone-website">Site web</label>
                  <input
                    id="standalone-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={websiteHoneypot}
                    onChange={(e) => setWebsiteHoneypot(e.target.value)}
                  />
                </div>

                <div>
                  <label
                    htmlFor="standalone-fullName"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Nom et prénoms <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="standalone-fullName"
                    type="text"
                    required
                    maxLength={140}
                    disabled={previewMode}
                    placeholder="Ex. : Clément Mbakop"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border border-stone-300 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#B88A1E] focus:border-[#B88A1E] disabled:bg-stone-50"
                  />
                </div>

                <div>
                  <label
                    htmlFor="standalone-email"
                    className="block text-sm font-semibold text-slate-800 mb-1.5"
                  >
                    Adresse e-mail <span className="text-red-600">*</span>
                  </label>
                  <input
                    id="standalone-email"
                    type="email"
                    required
                    maxLength={254}
                    disabled={previewMode}
                    placeholder="votre.nom@exemple.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (alreadyRegistered && onResetAlreadyRegistered) {
                        onResetAlreadyRegistered();
                      }
                    }}
                    className="w-full px-4 py-3 rounded-xl border border-stone-300 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#B88A1E] focus:border-[#B88A1E] disabled:bg-stone-50"
                  />
                  <p className="text-xs text-slate-500 mt-1.5">
                    Utilisée uniquement pour votre identification et éviter les doublons sur
                    l&apos;édition {edition.year}. Aucun e-mail ne vous sera envoyé.
                  </p>
                </div>

                {!alreadyRegistered && (
                  <div>
                    <label
                      htmlFor="standalone-recoveryCode"
                      className="block text-sm font-semibold text-slate-800 mb-1.5"
                    >
                      Code personnel de récupération{' '}
                      <span className="text-xs font-normal text-slate-500">
                        (recommandé, facultatif)
                      </span>
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="standalone-recoveryCode"
                        type="password"
                        maxLength={24}
                        autoComplete="off"
                        disabled={previewMode}
                        placeholder="Ex. : un mot ou code secret (4 à 24 caractères)"
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value)}
                        className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#B88A1E] focus:border-[#B88A1E] disabled:bg-stone-50"
                      />
                    </div>
                    <p className="text-xs text-slate-500 mt-1.5">
                      Vous permettra de retrouver facilement votre verset si vous perdez votre lien
                      personnel (mémorisez-le bien ; aucun e-mail n&apos;est envoyé).
                    </p>
                  </div>
                )}

                <div className="bg-[#FAF9F6] border border-stone-200 rounded-xl p-4">
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={previewMode}
                      checked={privacyAccepted}
                      onChange={(e) => setPrivacyAccepted(e.target.checked)}
                      className="mt-1 w-4 h-4 rounded border-stone-400 text-[#0B1B3B] focus:ring-[#B88A1E]"
                    />
                    <span className="text-xs text-slate-700 leading-relaxed">
                      J&apos;accepte la{' '}
                      <button
                        type="button"
                        onClick={() => setShowPrivacyModal(true)}
                        className="font-semibold text-[#0B1B3B] underline hover:text-[#9A7214] cursor-pointer"
                      >
                        politique de confidentialité de la MCA
                      </button>{' '}
                      et le traitement de mon nom et de mon adresse e-mail pour l&apos;attribution de
                      mon verset de l&apos;année {edition.year}.
                    </span>
                  </label>
                </div>

                {displayedError && (
                  <div
                    role="alert"
                    className="rounded-xl p-4 text-sm border bg-red-50 border-red-200 text-red-800"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                      <p>{displayedError}</p>
                    </div>
                  </div>
                )}

                {alreadyRegistered && onRecovered ? (
                  <VerseRecoveryCard
                    editionYear={edition.year}
                    email={email}
                    initialRecoveryCode={recoveryCode}
                    websiteHoneypot={websiteHoneypot}
                    onRecovered={onRecovered}
                    onUseAnotherEmail={() => {
                      setEmail('');
                      setRecoveryCode('');
                      onResetAlreadyRegistered?.();
                    }}
                  />
                ) : (
                  <button
                    type="submit"
                    disabled={submitting || previewMode}
                    className="w-full py-4 px-6 rounded-xl bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-bold tracking-[0.12em] uppercase transition-colors disabled:opacity-70 flex items-center justify-center gap-2.5 cursor-pointer border border-[#B88A1E] shadow-sm"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin text-[#E6C767]" />
                        Attribution en cours…
                      </>
                    ) : (
                      <>
                        RECEVOIR MON VERSET
                        <ArrowRight className="w-4 h-4 text-[#E6C767]" />
                      </>
                    )}
                  </button>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-[#9A7214]" />
                    Données protégées · Résultat immédiat
                  </span>
                  <span>Téléchargement PNG &amp; JPEG HD</span>
                </div>
              </form>
            </section>
          )}
        </section>

        {/* Minimal isolated institutional signature (no links to site/admin) */}
        <footer className="mt-8 pt-4 text-center space-y-2">
          <div className="inline-flex items-center justify-center gap-2 text-[11px] font-bold tracking-[0.16em] uppercase text-[#9A7214]">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#B88A1E]" />
            <span>{motto}</span>
          </div>
          <p className="text-[11px] text-slate-400">
            {organizationName} · Édition {edition.year}
          </p>
        </footer>
      </main>

      {/* Inline Privacy Policy Modal (keeps participant inside isolated standalone page) */}
      {showPrivacyModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="standalone-privacy-title"
        >
          <div className="bg-white border border-stone-200 rounded-2xl max-w-lg w-full max-h-[82vh] flex flex-col shadow-xl">
            <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#B88A1E]" />
                <h3
                  id="standalone-privacy-title"
                  className="font-editorial text-lg font-bold text-[#0B1B3B]"
                >
                  Politique de confidentialité — MCA
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                aria-label="Fermer"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {privacyPolicyText}
            </div>
            <div className="px-6 py-3.5 border-t border-stone-200 flex justify-end">
              <button
                type="button"
                onClick={() => setShowPrivacyModal(false)}
                className="px-4 py-2 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer"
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
