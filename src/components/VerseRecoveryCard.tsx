import React, { useState } from 'react';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from 'lucide-react';
import { checkPublicGuard } from '../services/apiService';
import {
  recoverPersonalLinkWithCode,
  recoverPersonalLinkWithGoogle,
} from '../services/firestoreService';
import { PersonalLink } from '../types';

interface VerseRecoveryCardProps {
  editionYear: string;
  email: string;
  initialRecoveryCode?: string;
  websiteHoneypot?: string;
  allowEditEmail?: boolean;
  startExpanded?: boolean;
  onRecovered: (personalLink: PersonalLink) => void;
  onUseAnotherEmail?: () => void;
}

/**
 * Secure identity-verified recovery card (« REVOIR MON VERSET »).
 * - NEVER assigns a new verse or modifies existing draw state.
 * - NEVER sends automated emails.
 * - NEVER allows retrieving another participant's verse using only name + email.
 *   Requires either: (1) exact per-edition personal recovery code (SHA-256 verified + rate-limited)
 *   or (2) Google verified email ownership matching the participant's registered email.
 */
export function VerseRecoveryCard({
  editionYear,
  email,
  initialRecoveryCode = '',
  websiteHoneypot = '',
  allowEditEmail = false,
  startExpanded = false,
  onRecovered,
  onUseAnotherEmail,
}: VerseRecoveryCardProps) {
  const [showVerification, setShowVerification] = useState(startExpanded);
  const [targetEmail, setTargetEmail] = useState(email);
  const [recoveryCode, setRecoveryCode] = useState(initialRecoveryCode);
  const [verifyingCode, setVerifyingCode] = useState(false);
  const [verifyingGoogle, setVerifyingGoogle] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);

  const effectiveEmail = allowEditEmail ? targetEmail : email;
  const isBusy = verifyingCode || verifyingGoogle;

  const handleVerifyByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isBusy) return;
    setVerifyError(null);
    setVerifyingCode(true);
    try {
      await checkPublicGuard(websiteHoneypot, `recover_${editionYear}`);
      const link = await recoverPersonalLinkWithCode(editionYear, effectiveEmail, recoveryCode);
      onRecovered(link);
    } catch (err) {
      setVerifyError(
        err instanceof Error
          ? err.message
          : 'Impossible de vérifier votre code personnel pour le moment.'
      );
    } finally {
      setVerifyingCode(false);
    }
  };

  const handleVerifyWithGoogle = async () => {
    if (isBusy) return;
    setVerifyError(null);
    setVerifyingGoogle(true);
    try {
      const link = await recoverPersonalLinkWithGoogle(editionYear, effectiveEmail);
      onRecovered(link);
    } catch (err) {
      setVerifyError(
        err instanceof Error
          ? err.message
          : "Impossible de confirmer votre identité avec Google pour le moment."
      );
    } finally {
      setVerifyingGoogle(false);
    }
  };

  return (
    <div className="rounded-2xl border border-[#D4AF37] bg-[#FFFDF7] p-5 sm:p-6 space-y-4">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-full bg-amber-100 border border-[#D4AF37]/60 text-[#8A640F] flex items-center justify-center shrink-0 mt-0.5">
          <ShieldCheck className="w-4.5 h-4.5" />
        </div>
        <div className="space-y-1 text-left">
          <p className="text-sm font-bold text-[#0B1B3B]">
            Vous avez déjà reçu votre verset pour cette édition. Vous pouvez retrouver votre résultat
            ci-dessous.
          </p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Votre verset attribué lors de votre première inscription pour l&apos;édition{' '}
            <strong>{editionYear}</strong> est conservé à l&apos;identique. Aucun nouveau tirage ne
            sera effectué.
          </p>
        </div>
      </div>

      {!showVerification ? (
        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={() => setShowVerification(true)}
            className="w-full py-3.5 px-6 rounded-xl bg-[#9A7214] hover:bg-[#7F5D0E] text-white text-sm font-bold tracking-[0.12em] uppercase transition-colors flex items-center justify-center gap-2.5 cursor-pointer shadow-sm"
          >
            <RotateCcw className="w-4 h-4" />
            REVOIR MON VERSET
          </button>

          {onUseAnotherEmail && (
            <button
              type="button"
              onClick={onUseAnotherEmail}
              className="w-full text-xs text-slate-600 hover:text-[#0B1B3B] underline py-1 cursor-pointer"
            >
              Saisir une autre adresse e-mail
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white border border-stone-200 rounded-xl p-4 sm:p-5 space-y-4 text-left">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-[0.12em] text-[#9A7214]">
              Vérification sécurisée de votre identité
            </p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pour protéger la confidentialité de chaque participant, confirmez votre identité par
              l&apos;une des deux méthodes ci-dessous (aucun e-mail automatique n&apos;est envoyé).
            </p>
          </div>

          {allowEditEmail && (
            <div>
              <label
                htmlFor={`recover-email-${editionYear}`}
                className="block text-xs font-semibold text-slate-700 mb-1"
              >
                Adresse e-mail utilisée lors de votre inscription
              </label>
              <input
                id={`recover-email-${editionYear}`}
                type="email"
                required
                maxLength={254}
                placeholder="votre.nom@exemple.com"
                value={targetEmail}
                onChange={(e) => setTargetEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-[#B88A1E]"
              />
            </div>
          )}

          {/* Method 1: Personal Recovery Code */}
          <form onSubmit={handleVerifyByCode} className="space-y-2.5">
            <label
              htmlFor={`recover-code-${editionYear}`}
              className="block text-xs font-semibold text-slate-700"
            >
              Option 1 · Code personnel de récupération (si défini à l&apos;inscription)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id={`recover-code-${editionYear}`}
                  type="password"
                  maxLength={24}
                  autoComplete="off"
                  placeholder="Votre code personnel (4 à 24 car.)"
                  value={recoveryCode}
                  onChange={(e) => setRecoveryCode(e.target.value)}
                  className="w-full pl-9 pr-3.5 py-2.5 rounded-lg border border-stone-300 text-sm text-slate-950 focus:outline-none focus:ring-2 focus:ring-[#B88A1E]"
                />
              </div>
              <button
                type="submit"
                disabled={isBusy || recoveryCode.trim().length < 4}
                className="px-4 py-2.5 rounded-lg bg-[#9A7214] hover:bg-[#7F5D0E] text-white text-xs font-bold uppercase tracking-wider disabled:opacity-50 inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {verifyingCode ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Vérification…
                  </>
                ) : (
                  'Afficher mon verset'
                )}
              </button>
            </div>
          </form>

          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="h-px flex-1 bg-stone-200" />
            <span className="uppercase tracking-wider font-semibold">ou</span>
            <span className="h-px flex-1 bg-stone-200" />
          </div>

          {/* Method 2: Instant Google Verified Email Ownership (works for legacy & Gmail accounts) */}
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-700">
              Option 2 · Confirmer votre adresse e-mail avec Google
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Idéal si vous n&apos;aviez pas défini de code personnel lors de votre première
              inscription. Votre compte Google doit correspondre exactement à{' '}
              <strong className="text-slate-700">{effectiveEmail || 'votre adresse e-mail'}</strong>.
            </p>
            <button
              type="button"
              disabled={isBusy}
              onClick={handleVerifyWithGoogle}
              className="w-full py-2.5 px-4 rounded-lg border border-[#0B1B3B] bg-white hover:bg-stone-50 text-[#0B1B3B] text-xs font-bold tracking-wide inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {verifyingGoogle ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Confirmation Google en cours…
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 text-[#9A7214]" />
                  Confirmer mon identité avec Google et revoir mon verset
                </>
              )}
            </button>
          </div>

          {verifyError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 p-3 text-xs text-red-800 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{verifyError}</span>
            </div>
          )}

          {onUseAnotherEmail && (
            <div className="pt-1 border-t border-stone-100 text-center">
              <button
                type="button"
                onClick={onUseAnotherEmail}
                className="text-xs text-slate-600 hover:text-[#0B1B3B] underline cursor-pointer"
              >
                Saisir une autre adresse e-mail
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
