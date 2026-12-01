import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Calendar, Lock, ShieldCheck } from 'lucide-react';
import { PublicFooter } from '../components/PublicFooter';
import { PublicHeader } from '../components/PublicHeader';
import {
  INITIAL_EDITION_2026,
  MCA_MOTTO,
  MCA_ORGANIZATION_NAME,
  OFFICIAL_MCA_LOGO_URL,
} from '../constants/mca';
import { resolveEditionPublicationStatus } from '../lib/editionHelpers';
import { getGeneralSettings, listPublishedEditions } from '../services/firestoreService';
import { Edition, GeneralSettings } from '../types';

export function HomePage() {
  const [editions, setEditions] = useState<Edition[]>([]);
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    const load = async () => {
      try {
        const [edList, general] = await Promise.all([
          listPublishedEditions().catch(() => []),
          getGeneralSettings().catch(() => null),
        ]);
        if (mounted) {
          setEditions(edList);
          setSettings(general);
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void load();
    return () => {
      mounted = false;
    };
  }, []);

  const logoUrl = settings?.officialLogoUrl || OFFICIAL_MCA_LOGO_URL;
  const motto = settings?.motto || MCA_MOTTO;
  const primaryEdition =
    editions.find((e) => resolveEditionPublicationStatus(e) === 'published') || editions[0] || null;
  const activeYear = primaryEdition?.year || '2026';

  return (
    <div className="min-h-screen flex flex-col bg-white text-slate-950">
      <PublicHeader logoUrl={logoUrl} activeYear={activeYear} />

      <main className="flex-1">
        {/* Institutional Hero Section */}
        <section className="relative bg-[#FAF9F6] border-b border-stone-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 lg:py-24">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
              <div className="lg:col-span-7 space-y-6">
                <p className="text-xs font-semibold tracking-[0.18em] uppercase text-[#9A7214]">
                  {settings?.organizationName || MCA_ORGANIZATION_NAME}
                </p>

                <h1 className="font-editorial text-4xl sm:text-5xl lg:text-[3.25rem] font-bold text-[#0B1B3B] leading-[1.12]">
                  Mon Verset de l&apos;Année
                </h1>

                <p className="text-base sm:text-lg text-slate-700 leading-relaxed max-w-2xl">
                  Chaque année, la Mission de Christ en Action rassemble ses membres et sympathisants
                  autour d&apos;une vision biblique commune. Recevez votre verset individuel tiré avec
                  équité et téléchargez votre affiche officielle personnalisée.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-2">
                  <Link
                    to={`/verset/${activeYear}`}
                    className="inline-flex items-center gap-2.5 px-6 py-3.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-semibold tracking-wide transition-colors border border-[#B88A1E]/60"
                  >
                    Participer à l&apos;édition {activeYear}
                    <ArrowRight className="w-4 h-4 text-[#E6C767]" />
                  </Link>
                </div>

                <div className="pt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500 border-t border-stone-200/80">
                  <span>Tirage individuel équilibré</span>
                  <span aria-hidden="true">·</span>
                  <span>Affiche officielle HD (PNG &amp; JPEG)</span>
                  <span aria-hidden="true">·</span>
                  <span>Lien personnel sécurisé</span>
                </div>
              </div>

              {/* Right Institutional Emblem & Featured Edition Panel */}
              <div className="lg:col-span-5">
                <div className="bg-white border border-[#D4AF37]/60 rounded-xl p-8 text-center shadow-sm">
                  <div className="w-36 h-36 mx-auto mb-5 flex items-center justify-center">
                    <img
                      src={logoUrl}
                      alt="Logo officiel de la Mission de Christ en Action (MCA)"
                      referrerPolicy="no-referrer"
                      className="max-w-full max-h-full object-contain"
                    />
                  </div>

                  <p className="text-xs font-semibold tracking-[0.14em] uppercase text-[#9A7214]">
                    {primaryEdition ? `Édition ${primaryEdition.year}` : `Édition ${INITIAL_EDITION_2026.year}`}
                  </p>

                  <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#0B1B3B] mt-2 leading-snug">
                    {primaryEdition?.theme || INITIAL_EDITION_2026.theme}
                  </h2>

                  <div className="my-5 h-px bg-stone-200 w-24 mx-auto" />

                  <p className="text-xs uppercase tracking-wider text-slate-500 font-medium mb-2">
                    Verset de base de l&apos;année
                  </p>
                  <blockquote className="font-editorial italic text-base text-slate-800 leading-relaxed">
                    « {primaryEdition?.baseVerseText || INITIAL_EDITION_2026.baseVerseText} »
                  </blockquote>
                  <p className="text-sm font-semibold text-[#0B1B3B] mt-2">
                    {primaryEdition?.baseVerseReference || INITIAL_EDITION_2026.baseVerseReference}
                    <span className="font-normal text-slate-500">
                      {' '}
                      — {primaryEdition?.baseVerseTranslation || INITIAL_EDITION_2026.baseVerseTranslation}
                    </span>
                  </p>

                  <p className="mt-6 pt-4 border-t border-stone-100 text-[11px] font-bold tracking-[0.16em] text-[#9A7214] uppercase">
                    {motto}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Published Editions Directory */}
        <section className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-stone-200">
            <div>
              <p className="text-xs font-semibold tracking-[0.15em] uppercase text-[#9A7214]">
                Campagnes officielles
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B] mt-1">
                Éditions annuelles MCA
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-md">
              Chaque année possède son thème spirituel, son verset de base et son lien public dédié.
            </p>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-44 rounded-xl border border-stone-200 bg-stone-50 animate-pulse"
                />
              ))}
            </div>
          ) : editions.length === 0 ? (
            <div className="mt-8 bg-[#FAF9F6] border border-stone-200 rounded-xl p-8 text-center">
              <p className="font-editorial text-xl font-semibold text-[#0B1B3B]">
                L&apos;édition 2026 est prête à être initialisée
              </p>
              <p className="text-sm text-slate-600 mt-2 max-w-lg mx-auto">
                Connectez-vous à l&apos;espace administrateur pour activer l&apos;édition 2026
                (Josué 1:3) et valider la bibliothèque des versets complémentaires.
              </p>
              <Link
                to="/admin"
                className="inline-flex items-center gap-2 mt-5 px-5 py-2.5 rounded-lg bg-[#0B1B3B] text-white text-sm font-semibold hover:bg-[#162B54] transition-colors"
              >
                Accéder à l&apos;administration
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
              {editions.map((ed) => (
                <article
                  key={ed.year}
                  className="bg-white border border-stone-200 rounded-xl p-6 flex flex-col justify-between hover:border-[#B88A1E]/70 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-4 text-xs text-slate-500">
                      <span className="font-mono font-semibold text-[#9A7214] tabular-nums">
                        Édition {ed.year}
                      </span>
                      <span
                        className={
                          resolveEditionPublicationStatus(ed) === 'published'
                            ? 'text-emerald-700 font-medium'
                            : 'text-slate-500'
                        }
                      >
                        {resolveEditionPublicationStatus(ed) === 'published'
                          ? 'Inscriptions ouvertes'
                          : 'Édition clôturée'}
                      </span>
                    </div>
                    <h3 className="font-editorial text-xl font-bold text-[#0B1B3B] mt-2">
                      {ed.title}
                    </h3>
                    <p className="text-sm font-medium text-slate-800 mt-1.5">{ed.theme}</p>
                    <p className="text-xs text-slate-600 mt-3">
                      Verset de base : <strong className="text-[#0B1B3B]">{ed.baseVerseReference}</strong>{' '}
                      ({ed.baseVerseTranslation})
                    </p>
                  </div>

                  <div className="mt-6 pt-4 border-t border-stone-100 flex items-center justify-between gap-4">
                    <span className="font-mono text-xs text-slate-500">/recevoir/{ed.year}</span>
                    <Link
                      to={`/recevoir/${ed.year}`}
                      className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#0B1B3B] hover:text-[#9A7214] transition-colors"
                    >
                      {resolveEditionPublicationStatus(ed) === 'published'
                        ? 'Recevoir mon verset'
                        : 'Consulter la page'}
                      <ArrowRight className="w-4 h-4" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        {/* Institutional Principles */}
        <section className="bg-[#FAF9F6] border-t border-stone-200">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="space-y-2.5">
                <BookOpen className="w-5 h-5 text-[#B88A1E]" />
                <h3 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                  Verset de base et verset individuel
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Le verset de base porte la vision annuelle de toute l&apos;église. Chaque participant
                  reçoit en complément un passage biblique personnel approuvé et en lien avec le thème.
                </p>
              </div>
              <div className="space-y-2.5">
                <Calendar className="w-5 h-5 text-[#B88A1E]" />
                <h3 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                  Répartition juste et permanente
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Chaque nouveau participant reçoit un verset distinct tant que des passages approuvés
                  restent non attribués, puis une répartition équilibrée est assurée. Votre verset vous
                  reste acquis toute l&apos;année.
                </p>
              </div>
              <div className="space-y-2.5">
                <ShieldCheck className="w-5 h-5 text-[#B88A1E]" />
                <h3 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                  Confidentialité et lien sécurisé
                </h3>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Vos coordonnées demeurent strictement privées. Votre lien personnel ne contient jamais
                  votre adresse e-mail et donne uniquement accès à votre affiche officielle.
                </p>
              </div>
            </div>

            <div className="mt-10 pt-6 border-t border-stone-200 flex items-center justify-between flex-wrap gap-4 text-xs text-slate-500">
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-[#0B1B3B]" />
                <span>Protection des données personnelles conforme aux engagements de la MCA.</span>
              </div>
              <Link to="/confidentialite" className="text-[#0B1B3B] font-medium hover:underline">
                Lire la politique de confidentialité
              </Link>
            </div>
          </div>
        </section>
      </main>

      <PublicFooter logoUrl={logoUrl} motto={motto} />
    </div>
  );
}
