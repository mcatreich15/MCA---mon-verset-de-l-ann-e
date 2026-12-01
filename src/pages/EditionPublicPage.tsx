import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowRight, CheckCircle2, KeyRound, Loader2, Lock, RotateCcw } from 'lucide-react';
import { PublicFooter } from '../components/PublicFooter';
import { PublicHeader } from '../components/PublicHeader';
import { VerseRecoveryCard } from '../components/VerseRecoveryCard';
import { MCA_MOTTO, OFFICIAL_MCA_LOGO_URL } from '../constants/mca';
import { checkPublicGuard } from '../services/apiService';
import {
  AlreadyRegisteredError,
  EditionClosedError,
  getEdition,
  getGeneralSettings,
  participateInEdition,
} from '../services/firestoreService';
import { resolveEditionPublicationStatus } from '../lib/editionHelpers';
import { Edition, GeneralSettings, PersonalLink } from '../types';

export function EditionPublicPage() {
  const { year = '2026' } = useParams<{ year: string }>();
  const navigate = useNavigate();

  const [edition, setEdition] = useState<Edition | null>(null);
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Form state (French only)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);
  const [showClosedRecovery, setShowClosedRecovery] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setNotFound(false);
      try {
        const [ed, gen] = await Promise.all([
          getEdition(year),
          getGeneralSettings().catch(() => null),
        ]);
        if (!active) return;
        if (!ed) {
          setNotFound(true);
          setEdition(null);
        } else {
          const pubStatus = resolveEditionPublicationStatus(ed);
          if (pubStatus === 'draft' || pubStatus === 'in_review') {
            setNotFound(true);
            setEdition(null);
          } else {
            setEdition(ed);
          }
        }
        setSettings(gen);
      } catch (err) {
        if (active) {
          setErrorMsg(
            err instanceof Error ? err.message : "Impossible de charger cette édition."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [year]);

  const logoUrl = settings?.officialLogoUrl || OFFICIAL_MCA_LOGO_URL;
  const motto = settings?.motto || MCA_MOTTO;

  const isDateOutsideWindow = (() => {
    if (!edition) return false;
    const today = new Date().toISOString().slice(0, 10);
    if (edition.startDate && today < edition.startDate) return true;
    if (edition.endDate && today > edition.endDate) return true;
    return false;
  })();

  const publicationStatus = edition ? resolveEditionPublicationStatus(edition) : null;
  const canParticipate = Boolean(
    edition && publicationStatus === 'published' && !isDateOutsideWindow
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!edition) return;
    setErrorMsg(null);
    setAlreadyRegistered(false);

    if (fullName.trim().length < 2) {
      setErrorMsg('Veuillez renseigner votre nom et prénoms.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Veuillez saisir une adresse e-mail valide.');
      return;
    }
    const cleanCode = recoveryCode.trim();
    if (cleanCode.length > 0 && (cleanCode.length < 4 || cleanCode.length > 24)) {
      setErrorMsg(
        'Le code personnel de récupération doit contenir entre 4 et 24 caractères (ou être laissé vide).'
      );
      return;
    }
    if (!privacyAccepted) {
      setErrorMsg('Veuillez accepter la politique de confidentialité pour continuer.');
      return;
    }

    setSubmitting(true);
    try {
      // 1. Server-side anti-abuse check
      await checkPublicGuard(websiteHoneypot, `participate_${year}`);

      // 2. Atomic Firestore 2-phase balanced draw transaction
      const result = await participateInEdition({
        year: edition.year,
        fullName,
        email,
        privacyAccepted,
        recoveryCode: cleanCode,
      });

      // 3. Redirect immediately to the personal result & poster download page
      navigate(`/mon-verset/${result.personalLink.token}`, {
        replace: true,
        state: {
          justRegistered: true,
        },
      });
    } catch (err) {
      if (err instanceof AlreadyRegisteredError) {
        setAlreadyRegistered(true);
        setErrorMsg(err.message);
      } else if (err instanceof EditionClosedError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Une erreur s'est produite lors de l'attribution de votre verset."
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-slate-950">
      <PublicHeader logoUrl={logoUrl} activeYear={year} />

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-16">
        {loading ? (
          <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#B88A1E] mx-auto mb-3" />
            <p className="text-sm text-slate-600">Chargement de l&apos;édition {year}…</p>
          </div>
        ) : notFound || !edition ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center max-w-xl mx-auto">
            <img
              src={logoUrl}
              alt="Logo officiel MCA"
              referrerPolicy="no-referrer"
              className="h-24 w-auto object-contain mx-auto mb-5"
            />
            <h1 className="font-editorial text-2xl font-bold text-[#0B1B3B]">
              Édition {year} indisponible
            </h1>
            <p className="text-sm text-slate-600 mt-3 leading-relaxed">
              Cette édition annuelle n&apos;est pas encore publiée ou a été désactivée par
              l&apos;administration de la Mission de Christ en Action.
            </p>
            <Link
              to="/"
              className="inline-flex items-center gap-2 mt-6 px-5 py-2.5 rounded-lg bg-[#0B1B3B] text-white text-sm font-semibold hover:bg-[#162B54]"
            >
              Retour à l&apos;accueil
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left Column: Official Edition Identity & Base Verse */}
            <div className="lg:col-span-6 space-y-6">
              {edition.officialPosterUrl && (
                <div className="bg-white border border-[#D4AF37]/50 rounded-xl overflow-hidden shadow-sm">
                  <img
                    src={edition.officialPosterUrl}
                    alt={`Affiche officielle de l'édition ${edition.year}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-auto max-h-[65vh] object-contain mx-auto block"
                  />
                </div>
              )}
              <div className="bg-white border border-stone-200 rounded-xl p-7 sm:p-8">
                <div className="flex items-center gap-4 pb-6 border-b border-stone-200">
                  <img
                    src={logoUrl}
                    alt="Logo officiel de la Mission de Christ en Action (MCA)"
                    referrerPolicy="no-referrer"
                    className="h-20 w-auto object-contain shrink-0"
                  />
                  <div>
                    <p className="text-xs font-semibold tracking-[0.15em] uppercase text-[#9A7214]">
                      Mission de Christ en Action
                    </p>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B] mt-1 leading-tight">
                      {edition.title}
                    </h1>
                  </div>
                </div>

                <div className="mt-6 space-y-5">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Thème annuel officiel {edition.year}
                    </p>
                    <p className="font-editorial text-xl font-bold text-[#0B1B3B] mt-1.5 leading-snug">
                      {edition.theme}
                    </p>
                  </div>

                  <div className="bg-[#FAF9F6] border border-[#D4AF37]/50 rounded-lg p-5">
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#9A7214]">
                      Verset biblique de base de l&apos;année
                    </p>
                    <blockquote className="font-editorial italic text-lg text-slate-900 mt-2 leading-relaxed">
                      « {edition.baseVerseText} »
                    </blockquote>
                    <p className="text-sm font-semibold text-[#0B1B3B] mt-2.5">
                      {edition.baseVerseReference}{' '}
                      <span className="font-normal text-slate-500">
                        ({edition.baseVerseTranslation})
                      </span>
                    </p>
                  </div>

                  {edition.campaignIntro && (
                    <p className="text-sm text-slate-700 leading-relaxed">
                      {edition.campaignIntro}
                    </p>
                  )}

                  {edition.spiritualOrientation && (
                    <div className="pt-4 border-t border-stone-100">
                      <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-1.5">
                        Orientation spirituelle
                      </p>
                      <p className="text-sm text-slate-600 leading-relaxed whitespace-pre-line">
                        {edition.spiritualOrientation}
                      </p>
                    </div>
                  )}

                  {(edition.startDate || edition.endDate) && (
                    <p className="text-xs text-slate-500 pt-2 tabular-nums">
                      Période de participation :{' '}
                      {edition.startDate ? `du ${edition.startDate}` : ''}{' '}
                      {edition.endDate ? `au ${edition.endDate}` : ''}
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* Right Column: Participation Form */}
            <div className="lg:col-span-6">
              <div className="bg-white border border-[#D4AF37]/70 rounded-xl p-7 sm:p-8 shadow-sm">
                <div className="pb-5 border-b border-stone-200">
                  <p className="text-xs font-semibold uppercase tracking-[0.15em] text-[#9A7214]">
                    Tirage individuel · Français
                  </p>
                  <h2 className="font-editorial text-2xl font-bold text-[#0B1B3B] mt-1">
                    Recevez votre verset {edition.year}
                  </h2>
                  <p className="text-sm text-slate-600 mt-1.5">
                    Un passage biblique personnel, distinct du verset de base annuel, vous sera
                    attribué immédiatement avec votre affiche officielle.
                  </p>
                </div>

                {!canParticipate ? (
                  <div className="mt-6 bg-amber-50 border border-amber-200 rounded-lg p-5 text-sm text-amber-900 space-y-2">
                    <p className="font-semibold flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      Participation actuellement fermée
                    </p>
                    <p>
                      {isDateOutsideWindow
                        ? `La campagne ${edition.year} n'est pas ouverte à la date d'aujourd'hui.`
                        : `Les inscriptions pour l'édition ${edition.year} sont momentanément désactivées par l'administrateur.`}
                    </p>
                    <p className="pt-1 text-xs text-amber-800">
                      Si vous êtes déjà inscrit(e), utilisez votre lien personnel enregistré ou
                      retrouvez votre verset ci-dessous.
                    </p>
                    <div className="pt-2">
                      {!showClosedRecovery ? (
                        <button
                          type="button"
                          onClick={() => setShowClosedRecovery(true)}
                          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#9A7214] hover:bg-[#7F5D0E] text-white text-xs font-bold uppercase tracking-wider cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          REVOIR MON VERSET
                        </button>
                      ) : (
                        <VerseRecoveryCard
                          editionYear={edition.year}
                          email=""
                          allowEditEmail
                          startExpanded
                          onRecovered={(link: PersonalLink) => {
                            navigate(`/mon-verset/${link.token}`, {
                              replace: true,
                              state: { recovered: true },
                            });
                          }}
                        />
                      )}
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
                    {/* Anti-bot honeypot field (hidden from human users) */}
                    <div className="hidden" aria-hidden="true">
                      <label htmlFor="website">Site web</label>
                      <input
                        id="website"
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
                        htmlFor="fullName"
                        className="block text-sm font-semibold text-slate-800 mb-1.5"
                      >
                        Nom et prénoms <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="fullName"
                        type="text"
                        required
                        maxLength={140}
                        placeholder="Ex. : Clément Mbakop"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full px-4 py-3 rounded-lg border border-stone-300 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#B88A1E] focus:border-[#B88A1E]"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="email"
                        className="block text-sm font-semibold text-slate-800 mb-1.5"
                      >
                        Adresse e-mail <span className="text-red-600">*</span>
                      </label>
                      <input
                        id="email"
                        type="email"
                        required
                        maxLength={254}
                        placeholder="votre.nom@exemple.com"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (alreadyRegistered) {
                            setAlreadyRegistered(false);
                            setErrorMsg(null);
                          }
                        }}
                        className="w-full px-4 py-3 rounded-lg border border-stone-300 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#B88A1E] focus:border-[#B88A1E]"
                      />
                      <p className="text-xs text-slate-500 mt-1.5">
                        Utilisée uniquement pour votre identification et empêcher les doubles
                        inscriptions sur l&apos;édition {edition.year}. Aucun e-mail ne vous sera envoyé.
                      </p>
                    </div>

                    {!alreadyRegistered && (
                      <div>
                        <label
                          htmlFor="recoveryCode"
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
                            id="recoveryCode"
                            type="password"
                            maxLength={24}
                            autoComplete="off"
                            placeholder="Ex. : un mot ou code secret (4 à 24 caractères)"
                            value={recoveryCode}
                            onChange={(e) => setRecoveryCode(e.target.value)}
                            className="w-full pl-10 pr-4 py-3 rounded-lg border border-stone-300 text-sm text-slate-950 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#B88A1E] focus:border-[#B88A1E]"
                          />
                        </div>
                        <p className="text-xs text-slate-500 mt-1.5">
                          Vous permettra de retrouver votre verset si vous perdez votre lien
                          personnel (mémorisez-le bien ; aucun e-mail n&apos;est envoyé).
                        </p>
                      </div>
                    )}

                    <div className="bg-[#FAF9F6] border border-stone-200 rounded-lg p-4">
                      <label className="flex items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={privacyAccepted}
                          onChange={(e) => setPrivacyAccepted(e.target.checked)}
                          className="mt-1 w-4 h-4 rounded border-stone-400 text-[#0B1B3B] focus:ring-[#B88A1E]"
                        />
                        <span className="text-xs text-slate-700 leading-relaxed">
                          J&apos;accepte la{' '}
                          <Link
                            to="/confidentialite"
                            className="font-semibold text-[#0B1B3B] underline hover:text-[#9A7214]"
                          >
                            politique de confidentialité de la MCA
                          </Link>{' '}
                          et le traitement de mon nom et de mon adresse e-mail pour l&apos;attribution
                          de mon verset de l&apos;année {edition.year}.
                        </span>
                      </label>
                    </div>

                    {errorMsg && !alreadyRegistered && (
                      <div
                        role="alert"
                        className="rounded-lg p-4 text-sm border bg-red-50 border-red-200 text-red-800"
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                          <p>{errorMsg}</p>
                        </div>
                      </div>
                    )}

                    {alreadyRegistered ? (
                      <VerseRecoveryCard
                        editionYear={edition.year}
                        email={email}
                        initialRecoveryCode={recoveryCode}
                        websiteHoneypot={websiteHoneypot}
                        onRecovered={(link: PersonalLink) => {
                          navigate(`/mon-verset/${link.token}`, {
                            replace: true,
                            state: { recovered: true },
                          });
                        }}
                        onUseAnotherEmail={() => {
                          setEmail('');
                          setRecoveryCode('');
                          setAlreadyRegistered(false);
                          setErrorMsg(null);
                        }}
                      />
                    ) : (
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full py-3.5 px-6 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-bold tracking-wider uppercase transition-colors disabled:opacity-60 flex items-center justify-center gap-2.5 cursor-pointer border border-[#B88A1E]"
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

                    <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5 text-[#9A7214]" />
                        Données protégées · Affichage immédiat
                      </span>
                      <span>PNG &amp; JPEG haute définition</span>
                    </div>
                  </form>
                )}

                <div className="mt-6 pt-5 border-t border-stone-100 flex items-center justify-center gap-2 text-xs text-slate-500">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#B88A1E]" />
                  <span>{motto}</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <PublicFooter logoUrl={logoUrl} motto={motto} />
    </div>
  );
}
