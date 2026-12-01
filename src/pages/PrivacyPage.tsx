import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Loader2, ShieldCheck, Trash2 } from 'lucide-react';
import { PublicFooter } from '../components/PublicFooter';
import { PublicHeader } from '../components/PublicHeader';
import {
  DEFAULT_PRIVACY_POLICY_FR,
  MCA_MOTTO,
  OFFICIAL_MCA_LOGO_URL,
} from '../constants/mca';
import { checkPublicGuard } from '../services/apiService';
import { getGeneralSettings, submitDeletionRequest } from '../services/firestoreService';
import { GeneralSettings } from '../types';

export function PrivacyPage() {
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [editionYear, setEditionYear] = useState('2026');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [reason, setReason] = useState('');
  const [websiteHoneypot, setWebsiteHoneypot] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    getGeneralSettings()
      .then(setSettings)
      .catch(() => null);
  }, []);

  const handleDeletionRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    if (!/^[0-9]{4}$/.test(editionYear.trim())) {
      setErrorMsg("Veuillez indiquer une année d'édition valide (4 chiffres).");
      return;
    }
    if (fullName.trim().length < 2) {
      setErrorMsg('Veuillez renseigner votre nom et prénoms.');
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Veuillez saisir une adresse e-mail valide.');
      return;
    }

    setSubmitting(true);
    try {
      await checkPublicGuard(websiteHoneypot, 'deletion_request');
      await submitDeletionRequest({
        editionYear: editionYear.trim(),
        fullName,
        email,
        reason,
      });
      setSubmitted(true);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible d'enregistrer votre demande de suppression."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const logoUrl = settings?.officialLogoUrl || OFFICIAL_MCA_LOGO_URL;
  const motto = settings?.motto || MCA_MOTTO;

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F6] text-slate-950">
      <PublicHeader logoUrl={logoUrl} />

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
        <article className="bg-white border border-stone-200 rounded-xl p-7 sm:p-10">
          <div className="flex items-center gap-2.5 text-[#9A7214] mb-3">
            <ShieldCheck className="w-5 h-5" />
            <span className="text-xs font-semibold uppercase tracking-[0.16em]">
              Protection des données
            </span>
          </div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B] mb-6">
            Politique de confidentialité
          </h1>
          <div className="text-sm text-slate-700 leading-relaxed whitespace-pre-line max-w-prose">
            {settings?.privacyPolicyText || DEFAULT_PRIVACY_POLICY_FR}
          </div>
        </article>

        <section className="bg-white border border-stone-200 rounded-xl p-7 sm:p-10">
          <div className="flex items-center gap-2.5 text-[#0B1B3B] mb-2">
            <Trash2 className="w-5 h-5 text-[#B88A1E]" />
            <h2 className="font-editorial text-xl sm:text-2xl font-bold">
              Demande de suppression de vos données personnelles
            </h2>
          </div>
          <p className="text-sm text-slate-600 mb-6">
            Vous pouvez demander la suppression définitive de votre nom, de votre adresse e-mail et
            de votre lien personnel pour une édition donnée.
          </p>

          {submitted ? (
            <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-5 text-sm text-emerald-950 flex items-start gap-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">Demande de suppression enregistrée</p>
                <p className="mt-1">
                  L&apos;équipe d&apos;administration de la MCA traitera votre demande et supprimera
                  définitivement vos données personnelles de la base de données.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleDeletionRequest} className="space-y-4" noValidate>
              <div className="hidden" aria-hidden="true">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={websiteHoneypot}
                  onChange={(e) => setWebsiteHoneypot(e.target.value)}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label htmlFor="del-year" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Année d&apos;édition
                  </label>
                  <input
                    id="del-year"
                    type="text"
                    maxLength={4}
                    value={editionYear}
                    onChange={(e) => setEditionYear(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="del-name" className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Nom et prénoms
                  </label>
                  <input
                    id="del-name"
                    type="text"
                    required
                    maxLength={140}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="del-email" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Adresse e-mail utilisée
                </label>
                <input
                  id="del-email"
                  type="email"
                  required
                  maxLength={254}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
                />
              </div>

              <div>
                <label htmlFor="del-reason" className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Précision (facultatif)
                </label>
                <textarea
                  id="del-reason"
                  rows={3}
                  maxLength={1000}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
                />
              </div>

              {errorMsg && (
                <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                Soumettre ma demande de suppression
              </button>
            </form>
          )}
        </section>
      </main>

      <PublicFooter logoUrl={logoUrl} motto={motto} />
    </div>
  );
}
