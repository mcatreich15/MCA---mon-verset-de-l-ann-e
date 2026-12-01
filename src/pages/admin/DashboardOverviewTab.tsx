import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, RefreshCw } from 'lucide-react';
import { Edition, Participant, PersonalLink, Verse } from '../../types';

interface DashboardOverviewProps {
  mode: 'overview' | 'reports';
  editions: Edition[];
  selectedYear: string;
  onSelectYear: (year: string) => void;
  versesByYear: Record<string, Verse[]>;
  participantsByYear: Record<string, Participant[]>;
  personalLinks: PersonalLink[];
  onRefresh: () => void;
  refreshing: boolean;
}

export function DashboardOverviewTab({
  mode,
  editions,
  selectedYear,
  onSelectYear,
  versesByYear,
  participantsByYear,
  personalLinks,
  onRefresh,
  refreshing,
}: DashboardOverviewProps) {
  const allParticipants = useMemo(
    () => Object.values(participantsByYear).flat(),
    [participantsByYear]
  );

  const selectedParticipants = participantsByYear[selectedYear] || [];
  const selectedVerses = versesByYear[selectedYear] || [];
  const approvedVerses = selectedVerses.filter((v) => v.status === 'approved');
  const assignedVersesCount = approvedVerses.filter((v) => (v.assignedCount || 0) > 0).length;

  const totalDownloads = useMemo(() => {
    const relevant =
      mode === 'reports'
        ? personalLinks.filter((l) => l.editionYear === selectedYear)
        : personalLinks;
    return relevant.reduce((sum, l) => sum + Number(l.downloadCount || 0), 0);
  }, [personalLinks, mode, selectedYear]);

  // Balanced draw audit metrics for selected edition
  const balanceMetrics = useMemo(() => {
    if (approvedVerses.length === 0) {
      return { min: 0, max: 0, spread: 0, phase: 'Aucun verset approuvé' };
    }
    const counts = approvedVerses.map((v) => Number(v.assignedCount || 0));
    const min = Math.min(...counts);
    const max = Math.max(...counts);
    const phase =
      min === 0
        ? 'Phase 1 — Distribution des versets non attribués'
        : 'Phase 2 — Répartition équilibrée';
    return { min, max, spread: max - min, phase };
  }, [approvedVerses]);

  // Chart 1: Distribution of participants per verse
  const verseDistributionData = useMemo(() => {
    return approvedVerses
      .map((v) => ({
        reference: v.reference,
        participants: Number(v.assignedCount || 0),
      }))
      .sort((a, b) => b.participants - a.participants)
      .slice(0, 20);
  }, [approvedVerses]);

  // Chart 2: Daily registrations for selected edition
  const dailyRegistrationsData = useMemo(() => {
    const countsByDay = new Map<string, number>();
    for (const p of selectedParticipants) {
      const dateObj = p.createdAt?.toDate ? p.createdAt.toDate() : new Date();
      const dayKey = dateObj.toISOString().slice(0, 10);
      countsByDay.set(dayKey, (countsByDay.get(dayKey) || 0) + 1);
    }
    return Array.from(countsByDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, inscriptions]) => ({ date, inscriptions }));
  }, [selectedParticipants]);

  // CSV Report Export
  const exportDistributionCsv = () => {
    const header = ['Édition', 'Référence', 'Traduction', 'Statut', 'Attributions'];
    const rows = selectedVerses.map((v) => [
      v.editionYear,
      `"${v.reference.replace(/"/g, '""')}"`,
      `"${v.translation.replace(/"/g, '""')}"`,
      v.status,
      String(v.assignedCount || 0),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MCA-repartition-versets-${selectedYear}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  const exportParticipantsCsv = () => {
    const header = ['Édition', 'Nom et prénoms', 'E-mail (identification)', 'Verset', 'Traduction', 'Date'];
    const rows = selectedParticipants.map((p) => [
      p.editionYear,
      `"${p.fullName.replace(/"/g, '""')}"`,
      `"${p.email.replace(/"/g, '""')}"`,
      `"${p.verseReference.replace(/"/g, '""')}"`,
      `"${p.verseTranslation.replace(/"/g, '""')}"`,
      p.createdAt?.toDate ? p.createdAt.toDate().toISOString() : '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `MCA-participants-${selectedYear}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  };

  return (
    <div className="space-y-8">
      {/* Section Header & Edition Filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B]">
            {mode === 'overview' ? 'Tableau de bord institutionnel' : 'Statistiques et rapports'}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Données en temps réel connectées à Cloud Firestore pour l&apos;édition {selectedYear}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {editions.length > 0 && (
            <select
              aria-label="Sélectionner l'édition"
              value={selectedYear}
              onChange={(e) => onSelectYear(e.target.value)}
              className="px-3.5 py-2 rounded-lg border border-stone-300 bg-white text-sm font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#B88A1E]"
            >
              {editions.map((ed) => (
                <option key={ed.year} value={ed.year}>
                  Édition {ed.year}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            Actualiser
          </button>
          {mode === 'reports' && (
            <>
              <button
                type="button"
                onClick={exportDistributionCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#0B1B3B] text-white text-xs font-semibold hover:bg-[#162B54] cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV Répartition
              </button>
              <button
                type="button"
                onClick={exportParticipantsCsv}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#B88A1E] text-[#0B1B3B] bg-white hover:bg-amber-50 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                CSV Participants
              </button>
            </>
          )}
        </div>
      </div>

      {/* Primary KPI Grid (Single-Elevation, Tabular Numerals) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Participants (Total)</p>
          <p className="text-2xl font-bold text-[#0B1B3B] mt-2 font-mono tabular-nums">
            {allParticipants.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            {selectedParticipants.length} en {selectedYear}
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Versets approuvés</p>
          <p className="text-2xl font-bold text-[#0B1B3B] mt-2 font-mono tabular-nums">
            {approvedVerses.length}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            sur {selectedVerses.length} au total
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Versets attribués</p>
          <p className="text-2xl font-bold text-[#0B1B3B] mt-2 font-mono tabular-nums">
            {assignedVersesCount}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            distincts ({selectedYear})
          </p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Téléchargements</p>
          <p className="text-2xl font-bold text-[#0B1B3B] mt-2 font-mono tabular-nums">
            {totalDownloads}
          </p>
          <p className="text-xs text-slate-500 mt-1">Affiches PNG/JPEG</p>
        </div>

        <div className="bg-white border border-stone-200 rounded-xl p-5">
          <p className="text-xs font-medium text-slate-500">Écart d&apos;équilibre</p>
          <p className="text-2xl font-bold text-[#9A7214] mt-2 font-mono tabular-nums">
            {balanceMetrics.spread}
          </p>
          <p className="text-xs text-slate-500 mt-1 tabular-nums">
            Min {balanceMetrics.min} / Max {balanceMetrics.max}
          </p>
        </div>
      </div>

      {/* Balanced Draw Phase Audit Strip */}
      <div className="bg-white border border-stone-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-[#9A7214]">
            État du tirage équilibré ({selectedYear})
          </p>
          <p className="text-sm font-semibold text-[#0B1B3B] mt-0.5">{balanceMetrics.phase}</p>
        </div>
        <p className="text-xs text-slate-600 tabular-nums">
          Un écart ≤ 1 confirme l&apos;équité mathématique entre les {approvedVerses.length} versets approuvés.
        </p>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Registrations per day */}
        <div className="bg-white border border-stone-200 rounded-xl p-6">
          <h2 className="font-editorial text-lg font-bold text-[#0B1B3B] mb-1">
            Inscriptions par jour ({selectedYear})
          </h2>
          <p className="text-xs text-slate-500 mb-5">
            Évolution quotidienne réelle des participations enregistrées.
          </p>
          {dailyRegistrationsData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-stone-200 rounded-lg">
              Aucune inscription enregistrée pour l&apos;édition {selectedYear}.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyRegistrationsData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="inscriptions" name="Inscriptions" fill="#0B1B3B" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Distribution of participants per verse */}
        <div className="bg-white border border-stone-200 rounded-xl p-6">
          <h2 className="font-editorial text-lg font-bold text-[#0B1B3B] mb-1">
            Répartition des participants par verset ({selectedYear})
          </h2>
          <p className="text-xs text-slate-500 mb-5">
            Nombre d&apos;attributions pour chaque verset approuvé.
          </p>
          {verseDistributionData.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-stone-200 rounded-lg">
              Approuvez des versets complémentaires pour visualiser la répartition.
            </div>
          ) : (
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={verseDistributionData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                  <XAxis
                    dataKey="reference"
                    tick={{ fontSize: 10, fill: '#475569' }}
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    height={55}
                  />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="participants" name="Participants" fill="#B88A1E" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Editions History Table */}
      <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-stone-200 flex items-center justify-between">
          <div>
            <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
              Historique des éditions annuelles
            </h2>
            <p className="text-xs text-slate-500">
              Toutes les données des anciennes années sont conservées sans écrasement.
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            {editions.length} édition(s)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm text-left">
            <thead className="bg-stone-50 text-xs uppercase text-slate-500 border-b border-stone-200">
              <tr>
                <th className="px-6 py-3 font-semibold">Année</th>
                <th className="px-6 py-3 font-semibold">Thème officiel</th>
                <th className="px-6 py-3 font-semibold">Verset de base</th>
                <th className="px-6 py-3 font-semibold text-right">Approuvés</th>
                <th className="px-6 py-3 font-semibold text-right">Participants</th>
                <th className="px-6 py-3 font-semibold">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {editions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-8 text-center text-slate-500">
                    Aucune édition enregistrée. Créez l&apos;édition 2026 dans « Gestion des années ».
                  </td>
                </tr>
              ) : (
                editions.map((ed) => {
                  const edVerses = (versesByYear[ed.year] || []).filter(
                    (v) => v.status === 'approved'
                  ).length;
                  const edParticipants = (participantsByYear[ed.year] || []).length;
                  return (
                    <tr
                      key={ed.year}
                      onClick={() => onSelectYear(ed.year)}
                      className={`hover:bg-stone-50/80 cursor-pointer ${
                        ed.year === selectedYear ? 'bg-amber-50/40' : ''
                      }`}
                    >
                      <td className="px-6 py-3.5 font-mono font-bold text-[#0B1B3B] tabular-nums">
                        {ed.year}
                      </td>
                      <td className="px-6 py-3.5 font-medium text-slate-800 max-w-xs truncate">
                        {ed.theme}
                      </td>
                      <td className="px-6 py-3.5 text-slate-600">{ed.baseVerseReference}</td>
                      <td className="px-6 py-3.5 text-right font-mono tabular-nums">{edVerses}</td>
                      <td className="px-6 py-3.5 text-right font-mono font-semibold text-[#0B1B3B] tabular-nums">
                        {edParticipants}
                      </td>
                      <td className="px-6 py-3.5 text-xs">
                        {ed.isPublished && ed.isOpen
                          ? 'Publiée · Ouverte'
                          : ed.isPublished
                            ? 'Publiée · Fermée'
                            : 'Brouillon'}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
