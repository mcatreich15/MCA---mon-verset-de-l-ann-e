import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Check,
  CheckCircle2,
  Copy,
  Loader2,
  Share2,
  ShieldAlert,
} from 'lucide-react';
import { PosterCanvasPreview } from '../components/PosterCanvasPreview';
import { PublicFooter } from '../components/PublicFooter';
import { PublicHeader } from '../components/PublicHeader';
import { BUILT_IN_TEMPLATES, MCA_MOTTO, OFFICIAL_MCA_LOGO_URL } from '../constants/mca';
import {
  getPersonalLink,
  getTemplateById,
  incrementPersonalLinkDownload,
  listTemplates,
} from '../services/firestoreService';
import { getStandaloneResultUrl } from '../lib/editionHelpers';
import { PersonalLink, PosterTemplate } from '../types';

interface PersonalResultPageProps {
  standalone?: boolean;
}

export function PersonalResultPage({ standalone = false }: PersonalResultPageProps) {
  const { token = '', year: routeYear } = useParams<{ token: string; year?: string }>();
  const location = useLocation();
  const navState = (location.state || {}) as {
    justRegistered?: boolean;
    recovered?: boolean;
  };

  const [record, setRecord] = useState<PersonalLink | null>(null);
  const [primaryTemplate, setPrimaryTemplate] = useState<PosterTemplate | null>(null);
  const [availableTemplates, setAvailableTemplates] = useState<PosterTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const linkDoc = await getPersonalLink(token);
        if (!active) return;
        setRecord(linkDoc);
        if (linkDoc) {
          const [tpl, allTpls] = await Promise.all([
            getTemplateById(linkDoc.templateId),
            listTemplates(false).catch(() => []),
          ]);
          if (!active) return;
          const resolvedPrimary =
            tpl ||
            ({
              ...BUILT_IN_TEMPLATES[0],
              createdAt: linkDoc.createdAt,
              updatedAt: linkDoc.updatedAt,
            } as PosterTemplate);
          setPrimaryTemplate(resolvedPrimary);
          setSelectedTemplateId(resolvedPrimary.id);

          const merged = [resolvedPrimary];
          for (const t of allTpls) {
            if (!merged.some((m) => m.id === t.id)) {
              merged.push(t);
            }
          }
          setAvailableTemplates(merged);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [token]);

  const activeTemplate = useMemo(() => {
    return (
      availableTemplates.find((t) => t.id === selectedTemplateId) ||
      primaryTemplate
    );
  }, [availableTemplates, selectedTemplateId, primaryTemplate]);

  const personalUrl =
    standalone && (record?.editionYear || routeYear)
      ? getStandaloneResultUrl(record?.editionYear || routeYear || '', token)
      : `${window.location.origin}/mon-verset/${token}`;

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(personalUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  const handleShareWhatsApp = () => {
    if (!record) return;
    const message = [
      `MON VERSET DE L'ANNÉE ${record.editionYear} – Mission de Christ en Action (MCA)`,
      `Thème : ${record.theme}`,
      ``,
      `« ${record.verseText} »`,
      `— ${record.verseReference} (${record.verseTranslation})`,
      ``,
      `AVEC DIEU NOUS FERONS DES EXPLOITS`,
    ].join('\n');
    const url = `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.location.href = url;
  };

  const handleDownloaded = () => {
    if (record) {
      void incrementPersonalLinkDownload(record.token);
    }
  };

  const logoUrl = record?.logoUrl || OFFICIAL_MCA_LOGO_URL;
  const motto = record?.motto || MCA_MOTTO;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-slate-950">
      {standalone ? (
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0B1B3B] via-[#C59B27] to-[#0B1B3B]" />
      ) : (
        <PublicHeader logoUrl={logoUrl} activeYear={record?.editionYear || '2026'} />
      )}

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {loading ? (
          <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
            <Loader2 className="w-7 h-7 animate-spin text-[#B88A1E] mx-auto mb-3" />
            <p className="text-sm text-slate-600">Chargement de votre espace personnel…</p>
          </div>
        ) : !record || !activeTemplate ? (
          <div className="bg-white border border-stone-200 rounded-xl p-10 text-center max-w-xl mx-auto">
            <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center mx-auto mb-4">
              <ShieldAlert className="w-6 h-6" />
            </div>
            <h1 className="font-editorial text-2xl font-bold text-[#0B1B3B]">
              Lien personnel invalide ou révoqué
            </h1>
            <p className="text-sm text-slate-600 mt-3 leading-relaxed">
              Ce lien sécurisé n&apos;existe pas ou a été révoqué par l&apos;administration de la
              Mission de Christ en Action.
            </p>
            {!standalone && (
              <div className="mt-6 flex flex-wrap justify-center gap-3">
                <Link
                  to="/"
                  className="px-5 py-2.5 rounded-lg bg-[#0B1B3B] text-white text-sm font-semibold hover:bg-[#162B54]"
                >
                  Retour à l&apos;accueil MCA
                </Link>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Immediate Registration Confirmation Banner */}
            {navState.justRegistered && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-950 p-4 sm:p-5 flex items-start gap-3.5 text-sm">
                <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Votre verset de l&apos;année {record.editionYear} vous a été attribué avec succès
                  </p>
                  <p className="text-xs opacity-90">
                    Téléchargez dès maintenant votre affiche personnalisée en PNG ou JPEG ci-dessous
                    et copiez votre lien personnel sécurisé pour la retrouver à tout moment.
                  </p>
                </div>
              </div>
            )}

            {/* Verified Recovery Confirmation Banner (« REVOIR MON VERSET ») */}
            {navState.recovered && (
              <div className="rounded-xl border border-[#D4AF37] bg-[#FFFDF7] text-[#0B1B3B] p-4 sm:p-5 flex items-start gap-3.5 text-sm">
                <CheckCircle2 className="w-5 h-5 text-[#9A7214] shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    Votre verset initial de l&apos;édition {record.editionYear} a été retrouvé
                  </p>
                  <p className="text-xs text-slate-600">
                    Il s&apos;agit exactement du verset attribué lors de votre première participation.
                    Vous pouvez retélécharger votre affiche personnalisée en PNG ou JPEG et copier
                    votre lien personnel ci-dessous.
                  </p>
                </div>
              </div>
            )}

            {/* Personalized Header & Scripture Summary */}
            <section className="bg-white border border-[#D4AF37]/60 rounded-xl p-7 sm:p-10 text-center">
              <img
                src={logoUrl}
                alt="Logo officiel MCA"
                referrerPolicy="no-referrer"
                className="h-24 w-auto object-contain mx-auto mb-5"
              />
              <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[#9A7214]">
                {record.editionTitle}
              </p>
              <h1 className="font-editorial text-2xl sm:text-4xl font-bold text-[#0B1B3B] mt-2">
                Cher(ère) {record.fullName}, voici votre verset pour l&apos;année {record.editionYear}
              </h1>

              <div className="max-w-3xl mx-auto mt-7 bg-[#FAF9F6] border border-stone-200 rounded-xl p-6 sm:p-8">
                <blockquote className="font-editorial italic text-xl sm:text-2xl text-slate-900 leading-relaxed">
                  « {record.verseText} »
                </blockquote>
                <p className="mt-4 text-base font-bold text-[#0B1B3B]">
                  {record.verseReference}{' '}
                  <span className="font-normal text-slate-500">({record.verseTranslation})</span>
                </p>
              </div>

              <div className="mt-6 pt-5 border-t border-stone-100 flex flex-col sm:flex-row items-center justify-center gap-x-6 gap-y-2 text-xs text-slate-600">
                <span>
                  Thème {record.editionYear} :{' '}
                  <strong className="text-[#0B1B3B]">{record.theme}</strong>
                </span>
                <span className="hidden sm:inline" aria-hidden="true">
                  ·
                </span>
                <span>
                  Verset de base de l&apos;année :{' '}
                  <strong className="text-[#0B1B3B]">{record.baseVerseReference}</strong>
                </span>
              </div>
            </section>

            {/* Personalized Canvas Poster Studio & Downloads */}
            <section className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-stone-200">
                <div>
                  <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#0B1B3B]">
                    Votre affiche officielle personnalisée
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Prête pour le partage sur WhatsApp, les réseaux sociaux ou l&apos;impression.
                  </p>
                </div>

                {availableTemplates.length > 1 && (
                  <div className="flex items-center gap-2">
                    <label htmlFor="tpl-select" className="text-xs font-medium text-slate-600">
                      Format :
                    </label>
                    <select
                      id="tpl-select"
                      value={selectedTemplateId}
                      onChange={(e) => setSelectedTemplateId(e.target.value)}
                      className="text-xs font-medium border border-stone-300 rounded-lg px-3 py-2 bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#B88A1E]"
                    >
                      {availableTemplates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.format})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <PosterCanvasPreview
                template={activeTemplate}
                data={{
                  editionTitle: record.editionTitle,
                  year: record.editionYear,
                  participantName: record.fullName,
                  annualTheme: record.theme,
                  individualVerse: record.verseText,
                  verseReference: record.verseReference,
                  verseTranslation: record.verseTranslation,
                  baseVerseReference: record.baseVerseReference,
                  baseVerseText: record.baseVerseText,
                  motto: record.motto,
                  logoUrl: record.logoUrl,
                }}
                onDownloaded={handleDownloaded}
              />
            </section>

            {/* Personal Link Conservation & Sharing */}
            <section className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="space-y-1.5 flex-1">
                  <h3 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                    Votre lien personnel sécurisé
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    Conservez ce lien pour retrouver votre affiche à tout moment sans remplir le
                    formulaire à nouveau. Votre adresse e-mail n&apos;apparaît jamais dans ce lien.
                  </p>
                  <div className="mt-3 flex items-center gap-2">
                    <input
                      type="text"
                      readOnly
                      value={personalUrl}
                      className="flex-1 font-mono text-xs bg-[#FAF9F6] border border-stone-300 rounded-lg px-3 py-2.5 text-slate-800 select-all"
                    />
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copied ? <Check className="w-4 h-4 text-[#E6C767]" /> : <Copy className="w-4 h-4" />}
                      {copied ? 'Copié' : 'Copier'}
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  <button
                    type="button"
                    onClick={handleShareWhatsApp}
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Share2 className="w-4 h-4" />
                    Partager sur WhatsApp
                  </button>
                </div>
              </div>
            </section>
          </div>
        )}
      </main>

      {standalone ? (
        <footer className="py-6 text-center space-y-1.5">
          <p className="text-[11px] font-bold tracking-[0.16em] uppercase text-[#9A7214]">
            {motto}
          </p>
          <p className="text-[11px] text-slate-400">
            Mission de Christ en Action (MCA)
            {record ? ` · Édition ${record.editionYear}` : ''}
          </p>
        </footer>
      ) : (
        <PublicFooter logoUrl={logoUrl} motto={motto} />
      )}
    </div>
  );
}
