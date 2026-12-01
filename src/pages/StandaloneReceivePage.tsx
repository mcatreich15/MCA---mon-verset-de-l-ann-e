import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Clock, Loader2 } from 'lucide-react';
import {
  StandaloneEditionFormValues,
  StandaloneEditionShell,
} from '../components/StandaloneEditionShell';
import {
  DEFAULT_PRIVACY_POLICY_FR,
  MCA_MOTTO,
  MCA_ORGANIZATION_NAME,
  OFFICIAL_MCA_LOGO_URL,
} from '../constants/mca';
import {
  getStandaloneResultPath,
  resolveEditionPublicationStatus,
} from '../lib/editionHelpers';
import { checkPublicGuard } from '../services/apiService';
import {
  AlreadyRegisteredError,
  EditionClosedError,
  getEdition,
  getGeneralSettings,
  participateInEdition,
} from '../services/firestoreService';
import { Edition, GeneralSettings, PersonalLink } from '../types';

/**
 * Independent public route `/recevoir/:year`.
 * Gives members exclusive access to "RECEVOIR MON VERSET" for a specific annual edition,
 * with its official poster at top and ZERO main site menu, header, footer, or admin links.
 */
export function StandaloneReceivePage() {
  const { year = '' } = useParams<{ year: string }>();
  const navigate = useNavigate();

  const [edition, setEdition] = useState<Edition | null>(null);
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [alreadyRegistered, setAlreadyRegistered] = useState(false);

  const isValidYearParam = /^[0-9]{4}$/.test(year);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setErrorMsg(null);
      setAlreadyRegistered(false);
      if (!isValidYearParam) {
        setEdition(null);
        setLoading(false);
        return;
      }
      try {
        const [ed, gen] = await Promise.all([
          getEdition(year).catch(() => null),
          getGeneralSettings().catch(() => null),
        ]);
        if (!active) return;
        setEdition(ed);
        setSettings(gen);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [year, isValidYearParam]);

  const logoUrl = settings?.officialLogoUrl || OFFICIAL_MCA_LOGO_URL;
  const organizationName = settings?.organizationName || MCA_ORGANIZATION_NAME;
  const motto = settings?.motto || MCA_MOTTO;
  const privacyPolicyText = settings?.privacyPolicyText || DEFAULT_PRIVACY_POLICY_FR;

  const handleSubmit = async (values: StandaloneEditionFormValues) => {
    if (!edition) return;
    setErrorMsg(null);
    setAlreadyRegistered(false);
    setSubmitting(true);

    try {
      // 1. Server-side anti-abuse check
      await checkPublicGuard(values.websiteHoneypot, `participate_${edition.year}`);

      // 2. Atomic Firestore 2-phase balanced draw transaction
      const result = await participateInEdition({
        year: edition.year,
        fullName: values.fullName,
        email: values.email,
        privacyAccepted: values.privacyAccepted,
        recoveryCode: values.recoveryCode,
      });

      // 3. Step 2: Redirect immediately to isolated standalone result view
      navigate(getStandaloneResultPath(edition.year, result.personalLink.token), {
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

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0B1B3B] via-[#C59B27] to-[#0B1B3B]" />
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="bg-white border border-stone-200 rounded-2xl px-8 py-10 text-center max-w-sm w-full shadow-sm">
            <Loader2 className="w-7 h-7 animate-spin text-[#B88A1E] mx-auto mb-3" />
            <p className="text-sm text-slate-600">
              Chargement de l&apos;édition {isValidYearParam ? year : ''}…
            </p>
          </div>
        </main>
      </div>
    );
  }

  const publicationStatus = edition ? resolveEditionPublicationStatus(edition) : null;

  // Draft, In Review, or Non-Existent Edition: strictly unavailable (no form, no draft theme leak, no nav links)
  if (
    !edition ||
    !publicationStatus ||
    publicationStatus === 'draft' ||
    publicationStatus === 'in_review'
  ) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] text-slate-950 flex flex-col">
        <div className="h-1.5 w-full bg-gradient-to-r from-[#0B1B3B] via-[#C59B27] to-[#0B1B3B]" />
        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="bg-white border border-[#D4AF37]/50 rounded-2xl p-8 sm:p-10 text-center max-w-lg w-full shadow-sm space-y-5">
            <img
              src={logoUrl}
              alt="Logo officiel de la Mission de Christ en Action (MCA)"
              referrerPolicy="no-referrer"
              className="h-24 w-auto object-contain mx-auto"
            />
            <div className="w-11 h-11 rounded-full bg-stone-100 border border-stone-200 text-[#9A7214] flex items-center justify-center mx-auto">
              <Clock className="w-5 h-5" />
            </div>
            <div className="space-y-2">
              <p className="text-[11px] font-bold tracking-[0.18em] uppercase text-[#9A7214]">
                {organizationName}
              </p>
              <h1 className="font-editorial text-2xl font-bold text-[#0B1B3B]">
                {isValidYearParam
                  ? `Édition ${year} non encore publiée`
                  : 'Édition annuelle indisponible'}
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {publicationStatus === 'in_review'
                  ? `L'édition ${year} est actuellement en cours de validation par l'administration de la Mission de Christ en Action. Revenez bientôt pour recevoir votre verset.`
                  : isValidYearParam
                    ? `L'édition ${year} n'est pas encore ouverte au public. Ce lien permanent sera activé dès sa publication officielle par l'administration de la MCA.`
                    : "Ce lien de réception de verset annuel n'est pas valide ou n'a pas encore été publié."}
              </p>
            </div>
            <p className="pt-4 border-t border-stone-100 text-[11px] font-bold tracking-[0.16em] uppercase text-[#9A7214]">
              {motto}
            </p>
          </div>
        </main>
      </div>
    );
  }

  const handleRecovered = (personalLink: PersonalLink) => {
    navigate(getStandaloneResultPath(edition.year, personalLink.token), {
      replace: true,
      state: {
        recovered: true,
      },
    });
  };

  return (
    <StandaloneEditionShell
      edition={edition}
      logoUrl={logoUrl}
      organizationName={organizationName}
      motto={motto}
      privacyPolicyText={privacyPolicyText}
      submitting={submitting}
      errorMsg={errorMsg}
      alreadyRegistered={alreadyRegistered}
      onSubmit={handleSubmit}
      onRecovered={handleRecovered}
      onResetAlreadyRegistered={() => {
        setAlreadyRegistered(false);
        setErrorMsg(null);
      }}
    />
  );
}
