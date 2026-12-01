import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  KeyRound,
  Loader2,
  Search,
  ShieldOff,
  Trash2,
} from 'lucide-react';
import {
  deleteParticipantComplete,
  revokeAndRenewPersonalLink,
  revokePersonalLinkOnly,
  updateDeletionRequestStatus,
} from '../../services/firestoreService';
import {
  DeletionRequest,
  Edition,
  GeneralSettings,
  Participant,
} from '../../types';

interface ParticipantsTabProps {
  editions: Edition[];
  selectedYear: string;
  onSelectYear: (year: string) => void;
  participants: Participant[];
  deletionRequests: DeletionRequest[];
  settings: GeneralSettings | null;
  onChanged: () => Promise<void>;
}

export function ParticipantsAndEmailsTab({
  editions,
  selectedYear,
  onSelectYear,
  participants,
  deletionRequests,
  settings,
  onChanged,
}: ParticipantsTabProps) {
  const activeEdition = editions.find((e) => e.year === selectedYear) || editions[0] || null;

  const [subTab, setSubTab] = useState<'list' | 'deletion'>('list');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const filteredParticipants = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter(
      (p) =>
        p.fullName.toLowerCase().includes(q) ||
        p.email.toLowerCase().includes(q) ||
        p.verseReference.toLowerCase().includes(q)
    );
  }, [participants, searchQuery]);

  const copyPersonalLink = async (token: string) => {
    const url = `${window.location.origin}/mon-verset/${token}`;
    await navigator.clipboard.writeText(url);
    setCopiedToken(token);
    setTimeout(() => setCopiedToken(null), 2000);
  };

  const handleRenewLinkOnly = async (p: Participant) => {
    if (!activeEdition || !settings) return;
    setBusyKey(`renew_${p.emailHash}`);
    setFeedback(null);
    try {
      const newToken = await revokeAndRenewPersonalLink(p, activeEdition, settings);
      await onChanged();
      const personalUrl = `${window.location.origin}/mon-verset/${newToken}`;
      try {
        await navigator.clipboard.writeText(personalUrl);
        setCopiedToken(newToken);
        setTimeout(() => setCopiedToken(null), 2500);
      } catch {
        // Clipboard access may not be available in all contexts
      }
      setFeedback({
        type: 'ok',
        text: `Nouveau lien sécurisé généré pour ${p.fullName} (ancien lien révoqué, verset conservé) et copié dans le presse-papiers.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors du renouvellement du lien.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleRevokeOnly = async (p: Participant) => {
    setBusyKey(`revoke_${p.emailHash}`);
    setFeedback(null);
    try {
      await revokePersonalLinkOnly(p.personalToken);
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Lien personnel de ${p.fullName} révoqué avec succès.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de révoquer le lien.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleDeleteParticipant = async (p: Participant) => {
    setBusyKey(`del_${p.emailHash}`);
    setFeedback(null);
    try {
      await deleteParticipantComplete(p.editionYear, p.emailHash, p.personalToken);
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Données personnelles de ${p.fullName} définitivement supprimées de l'édition ${p.editionYear}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de la suppression.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleProcessDeletion = async (req: DeletionRequest) => {
    setBusyKey(`delreq_${req.id}`);
    setFeedback(null);
    try {
      const target = participants.find(
        (p) => p.editionYear === req.editionYear && p.emailHash === req.emailHash
      );
      await deleteParticipantComplete(req.editionYear, req.emailHash, target?.personalToken);
      await updateDeletionRequestStatus(req.id, 'completed');
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Suppression définitive exécutée pour ${req.fullName} (${req.email}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur lors de la suppression.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B]">
            Gestion des participants — Édition {selectedYear}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Accès strictement réservé aux administrateurs. Consultez les attributions, copiez ou
            renouvelez les liens personnels et traitez les demandes de suppression.
          </p>
        </div>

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
      </div>

      {feedback && (
        <div
          className={`rounded-lg px-4 py-3 text-sm border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg overflow-x-auto">
            <button
              type="button"
              onClick={() => setSubTab('list')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap tabular-nums ${
                subTab === 'list' ? 'bg-white text-[#0B1B3B] shadow-sm' : 'text-slate-600'
              }`}
            >
              Participants ({participants.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('deletion')}
              className={`px-3.5 py-1.5 text-xs font-semibold rounded-md cursor-pointer whitespace-nowrap tabular-nums ${
                subTab === 'deletion' ? 'bg-white text-[#0B1B3B] shadow-sm' : 'text-slate-600'
              }`}
            >
              Demandes de suppression ({deletionRequests.filter((r) => r.status === 'pending').length})
            </button>
          </div>

          {subTab === 'list' && (
            <div className="relative w-full md:w-72">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nom, e-mail ou verset…"
                className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-stone-300 bg-white text-sm"
              />
            </div>
          )}
        </div>

        {subTab === 'list' && (
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-stone-50 text-xs uppercase text-slate-500 border-b border-stone-200">
                  <tr>
                    <th className="px-5 py-3 font-semibold">Participant</th>
                    <th className="px-5 py-3 font-semibold">Verset attribué</th>
                    <th className="px-5 py-3 font-semibold">Date</th>
                    <th className="px-5 py-3 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {filteredParticipants.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-5 py-10 text-center text-slate-500">
                        Aucun participant inscrit pour l&apos;édition {selectedYear}.
                      </td>
                    </tr>
                  ) : (
                    filteredParticipants.map((p) => (
                      <tr key={p.emailHash} className="hover:bg-stone-50/60">
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-[#0B1B3B]">{p.fullName}</p>
                          <p className="text-xs text-slate-500 font-mono">{p.email}</p>
                        </td>
                        <td className="px-5 py-3.5">
                          <p className="font-semibold text-slate-800">{p.verseReference}</p>
                          <p className="text-xs text-slate-500 max-w-xs truncate">« {p.verseText} »</p>
                        </td>
                        <td className="px-5 py-3.5 text-xs font-mono text-slate-500 tabular-nums whitespace-nowrap">
                          {p.createdAt?.toDate
                            ? p.createdAt.toDate().toLocaleDateString('fr-FR')
                            : '—'}
                        </td>
                        <td className="px-5 py-3.5">
                          <div className="flex items-center justify-end gap-1.5">
                            <a
                              href={`/mon-verset/${p.personalToken}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Voir l'affiche"
                              className="p-2 rounded-lg border border-stone-200 text-slate-600 hover:bg-stone-50"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                            <button
                              type="button"
                              onClick={() => copyPersonalLink(p.personalToken)}
                              title="Copier le lien personnel"
                              className="p-2 rounded-lg border border-stone-200 text-slate-600 hover:bg-stone-50 cursor-pointer"
                            >
                              {copiedToken === p.personalToken ? (
                                <Check className="w-3.5 h-3.5 text-emerald-700" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleRenewLinkOnly(p)}
                              title="Générer un nouveau lien personnel (sans nouveau tirage)"
                              className="p-2 rounded-lg border border-stone-200 text-[#0B1B3B] hover:bg-stone-50 cursor-pointer"
                            >
                              {busyKey === `renew_${p.emailHash}` ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <KeyRound className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleRevokeOnly(p)}
                              title="Révoquer le lien actuel"
                              className="p-2 rounded-lg border border-stone-200 text-amber-700 hover:bg-amber-50 cursor-pointer"
                            >
                              <ShieldOff className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busyKey !== null}
                              onClick={() => handleDeleteParticipant(p)}
                              title="Supprimer définitivement (RGPD)"
                              className="p-2 rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {subTab === 'deletion' && (
          <div className="bg-white border border-stone-200 rounded-xl divide-y divide-stone-100">
            {deletionRequests.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">
                Aucune demande de suppression personnelle en attente.
              </div>
            ) : (
              deletionRequests.map((req) => (
                <div
                  key={req.id}
                  className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                >
                  <div>
                    <p className="font-semibold text-[#0B1B3B]">
                      {req.fullName}{' '}
                      <span className="font-mono text-xs text-slate-500">({req.email})</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Édition {req.editionYear} · Statut : <strong>{req.status}</strong>
                      {req.reason ? ` · Motif : ${req.reason}` : ''}
                    </p>
                  </div>
                  {req.status === 'pending' && (
                    <button
                      type="button"
                      disabled={busyKey !== null}
                      onClick={() => handleProcessDeletion(req)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Exécuter la suppression définitive
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}
