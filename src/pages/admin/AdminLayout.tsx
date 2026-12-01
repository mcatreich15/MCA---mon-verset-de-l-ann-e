import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart3,
  BookOpen,
  Calendar,
  FileImage,
  Home,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  ScrollText,
  Settings,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { OFFICIAL_MCA_LOGO_URL } from '../../constants/mca';
import { useAuth } from '../../contexts/AuthContext';
import {
  ensureInitialPlatformSetup,
  getGeneralSettings,
  listAdminInvites,
  listAdmins,
  listAllEditions,
  listAllPersonalLinks,
  listDeletionRequests,
  listParticipants,
  listTemplates,
  listVerses,
} from '../../services/firestoreService';
import {
  AdminInvite,
  AdminUser,
  DeletionRequest,
  Edition,
  GeneralSettings,
  Participant,
  PersonalLink,
  PosterTemplate,
  Verse,
} from '../../types';
import { DashboardOverviewTab } from './DashboardOverviewTab';
import { EditionsAndThemesTab } from './EditionsAndThemesTab';
import { ParticipantsAndEmailsTab } from './ParticipantsAndEmailsTab';
import { SettingsAndAdminsTab } from './SettingsAndAdminsTab';
import { TemplatesStudioTab } from './TemplatesStudioTab';
import { VersesAndAiTab } from './VersesAndAiTab';

type AdminMenuKey =
  | 'dashboard'
  | 'editions'
  | 'themes'
  | 'verses'
  | 'ai'
  | 'participants'
  | 'templates'
  | 'reports'
  | 'settings'
  | 'admins';

const ADMIN_MENUS: Array<{
  key: AdminMenuKey;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { key: 'dashboard', label: 'Tableau de bord', icon: LayoutDashboard },
  { key: 'editions', label: 'Gestion des années', icon: Calendar },
  { key: 'themes', label: 'Gestion des thèmes', icon: ScrollText },
  { key: 'verses', label: 'Bibliothèque des versets', icon: BookOpen },
  { key: 'ai', label: 'Génération IA des versets', icon: Sparkles },
  { key: 'participants', label: 'Gestion des participants', icon: Users },
  { key: 'templates', label: 'Bibliothèque des modèles', icon: FileImage },
  { key: 'reports', label: 'Statistiques et rapports', icon: BarChart3 },
  { key: 'settings', label: 'Paramètres généraux', icon: Settings },
  { key: 'admins', label: 'Gestion des administrateurs', icon: ShieldCheck },
];

export function AdminLayout() {
  const { user, adminProfile, loading, isAdmin, isSuperAdmin, authError, signInWithGoogle, signOut, getIdToken } =
    useAuth();

  const [activeMenu, setActiveMenu] = useState<AdminMenuKey>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // Real Firestore Admin Data State
  const [dataLoading, setDataLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [editions, setEditions] = useState<Edition[]>([]);
  const [selectedYear, setSelectedYear] = useState<string>('2026');
  const [templates, setTemplates] = useState<PosterTemplate[]>([]);
  const [versesByYear, setVersesByYear] = useState<Record<string, Verse[]>>({});
  const [participantsByYear, setParticipantsByYear] = useState<Record<string, Participant[]>>({});
  const [personalLinks, setPersonalLinks] = useState<PersonalLink[]>([]);
  const [deletionRequests, setDeletionRequests] = useState<DeletionRequest[]>([]);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [adminInvites, setAdminInvites] = useState<AdminInvite[]>([]);

  const loadAllAdminData = useCallback(async () => {
    if (!isAdmin || !adminProfile) return;
    setDataLoading(true);
    setLoadError(null);
    try {
      // Non-destructive initial setup if database is brand new
      await ensureInitialPlatformSetup(adminProfile.uid);

      const [
        general,
        edList,
        tplList,
        linkList,
        delList,
        admList,
        invList,
      ] = await Promise.all([
        getGeneralSettings(),
        listAllEditions(),
        listTemplates(true),
        listAllPersonalLinks(),
        listDeletionRequests(),
        listAdmins(),
        isSuperAdmin ? listAdminInvites() : Promise.resolve([]),
      ]);

      setSettings(general);
      setEditions(edList);
      setTemplates(tplList);
      setPersonalLinks(linkList);
      setDeletionRequests(delList);
      setAdmins(admList);
      setAdminInvites(invList);

      const effectiveYear =
        edList.some((e) => e.year === selectedYear)
          ? selectedYear
          : edList[0]?.year || '2026';
      setSelectedYear(effectiveYear);

      // Load verses and participants for every edition so stats & history stay 100% real
      const vMap: Record<string, Verse[]> = {};
      const pMap: Record<string, Participant[]> = {};
      await Promise.all(
        edList.map(async (ed) => {
          const [v, p] = await Promise.all([
            listVerses(ed.year, false),
            listParticipants(ed.year),
          ]);
          vMap[ed.year] = v;
          pMap[ed.year] = p;
        })
      );
      setVersesByYear(vMap);
      setParticipantsByYear(pMap);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les données de la base Firestore.'
      );
    } finally {
      setDataLoading(false);
    }
  }, [isAdmin, adminProfile, isSuperAdmin, selectedYear]);

  useEffect(() => {
    if (isAdmin && adminProfile) {
      void loadAllAdminData();
    }
  }, [isAdmin, adminProfile]);

  const logoUrl = settings?.officialLogoUrl || OFFICIAL_MCA_LOGO_URL;

  // Authentication Gate
  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm font-medium text-[#0B1B3B]">
          <Loader2 className="w-5 h-5 animate-spin text-[#B88A1E]" />
          Vérification de la session administrateur…
        </div>
      </div>
    );
  }

  if (!user || !isAdmin || !adminProfile) {
    return (
      <div className="min-h-screen bg-[#FAF9F6] flex flex-col items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-stone-200 rounded-xl p-8 text-center space-y-6">
          <img
            src={OFFICIAL_MCA_LOGO_URL}
            alt="Logo officiel MCA"
            referrerPolicy="no-referrer"
            className="h-24 w-auto object-contain mx-auto"
          />

          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#9A7214]">
              Espace sécurisé MCA
            </p>
            <h1 className="font-editorial text-2xl font-bold text-[#0B1B3B]">
              Administration – Mon Verset de l&apos;Année
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">
              Accès réservé exclusivement aux administrateurs autorisés de la Mission de Christ en
              Action via Firebase Authentication.
            </p>
          </div>

          {authError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3.5 text-xs text-red-800 text-left">
              {authError}
            </div>
          )}

          {user ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Connecté en tant que <strong className="text-slate-800">{user.email}</strong>
              </p>
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full py-3 px-5 rounded-lg border border-stone-300 text-sm font-semibold text-slate-800 hover:bg-stone-50 cursor-pointer"
              >
                Changer de compte Google
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="w-full py-3 px-5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-semibold transition-colors cursor-pointer border border-[#B88A1E]/60"
            >
              Se connecter avec Google (Administrateur)
            </button>
          )}

          <div className="pt-4 border-t border-stone-100">
            <Link to="/" className="text-xs font-medium text-slate-600 hover:text-[#0B1B3B]">
              ← Retour au portail public MCA
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const currentMenuObj = ADMIN_MENUS.find((m) => m.key === activeMenu) || ADMIN_MENUS[0];

  return (
    <div className="min-h-screen bg-[#FAF9F6] text-slate-950 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-68 bg-white border-r border-stone-200 shrink-0 sticky top-0 h-screen">
        <div className="h-16 px-5 border-b border-stone-200 flex items-center gap-3">
          <img
            src={logoUrl}
            alt="Logo officiel MCA"
            referrerPolicy="no-referrer"
            className="h-10 w-auto object-contain shrink-0"
          />
          <div className="min-w-0">
            <p className="font-editorial text-sm font-bold text-[#0B1B3B] truncate">
              MCA Administration
            </p>
            <p className="text-[11px] text-[#9A7214] font-semibold truncate">
              {adminProfile.role}
            </p>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
          {ADMIN_MENUS.map((item) => {
            const Icon = item.icon;
            const active = activeMenu === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveMenu(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer text-left ${
                  active
                    ? 'bg-[#0B1B3B] text-white'
                    : 'text-slate-700 hover:bg-stone-100 hover:text-[#0B1B3B]'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E6C767]' : 'text-slate-500'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-stone-200 space-y-2">
          <div className="px-2">
            <p className="text-xs font-semibold text-slate-800 truncate">{adminProfile.displayName}</p>
            <p className="text-[11px] text-slate-500 truncate font-mono">{adminProfile.email}</p>
          </div>
          <div className="flex items-center gap-2 pt-1">
            <Link
              to="/"
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 text-xs font-medium text-slate-700 hover:bg-stone-50"
            >
              <Home className="w-3.5 h-3.5" />
              Site public
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              title="Se déconnecter"
              className="inline-flex items-center justify-center p-2 rounded-lg border border-stone-200 text-slate-600 hover:bg-red-50 hover:text-red-700 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </aside>

      {/* Mobile Drawer Sidebar */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/40" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-white h-full flex flex-col z-10 shadow-xl">
            <div className="h-16 px-4 border-b border-stone-200 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img src={logoUrl} alt="Logo MCA" className="h-9 w-auto object-contain" />
                <span className="font-editorial text-sm font-bold text-[#0B1B3B]">
                  MCA Admin
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-2 rounded-lg text-slate-600"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-3 space-y-1">
              {ADMIN_MENUS.map((item) => {
                const Icon = item.icon;
                const active = activeMenu === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveMenu(item.key);
                      setSidebarOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-semibold text-left ${
                      active ? 'bg-[#0B1B3B] text-white' : 'text-slate-700 hover:bg-stone-100'
                    }`}
                  >
                    <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#E6C767]' : 'text-slate-500'}`} />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-stone-200 flex items-center justify-between gap-2">
              <Link to="/" className="text-xs font-semibold text-[#0B1B3B]">
                Portail public
              </Link>
              <button
                type="button"
                onClick={() => void signOut()}
                className="text-xs font-semibold text-red-700"
              >
                Déconnexion
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white/95 backdrop-blur-sm border-b border-stone-200 px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Ouvrir la navigation"
              className="lg:hidden p-2 rounded-lg text-slate-700 hover:bg-stone-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-xs text-slate-500 truncate">
              <span className="font-medium text-slate-400">Administration MCA</span>
              <span>/</span>
              <span className="font-semibold text-[#0B1B3B] truncate">{currentMenuObj.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              to={`/recevoir/${selectedYear}`}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-1.5 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-[#0B1B3B] whitespace-nowrap"
            >
              Lien public /recevoir/{selectedYear}
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-8 max-w-7xl w-full mx-auto">
          {loadError && (
            <div className="mb-6 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800">
              {loadError}
            </div>
          )}

          {dataLoading && editions.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-12 text-center">
              <Loader2 className="w-6 h-6 animate-spin text-[#B88A1E] mx-auto mb-3" />
              <p className="text-sm text-slate-600">
                Synchronisation avec Cloud Firestore en cours…
              </p>
            </div>
          ) : (
            <>
              {(activeMenu === 'dashboard' || activeMenu === 'reports') && (
                <DashboardOverviewTab
                  mode={activeMenu === 'dashboard' ? 'overview' : 'reports'}
                  editions={editions}
                  selectedYear={selectedYear}
                  onSelectYear={setSelectedYear}
                  versesByYear={versesByYear}
                  participantsByYear={participantsByYear}
                  personalLinks={personalLinks}
                  onRefresh={() => void loadAllAdminData()}
                  refreshing={dataLoading}
                />
              )}

              {(activeMenu === 'editions' || activeMenu === 'themes') && (
                <EditionsAndThemesTab
                  mode={activeMenu}
                  editions={editions}
                  templates={templates}
                  versesByYear={versesByYear}
                  officialLogoUrl={logoUrl}
                  organizationName={settings?.organizationName}
                  motto={settings?.motto}
                  privacyPolicyText={settings?.privacyPolicyText}
                  selectedYear={selectedYear}
                  onSelectYear={setSelectedYear}
                  onGoToVerses={() => setActiveMenu('verses')}
                  adminUid={adminProfile.uid}
                  onChanged={loadAllAdminData}
                />
              )}

              {(activeMenu === 'verses' || activeMenu === 'ai') && (
                <VersesAndAiTab
                  mode={activeMenu === 'verses' ? 'library' : 'ai'}
                  editions={editions}
                  selectedYear={selectedYear}
                  onSelectYear={setSelectedYear}
                  verses={versesByYear[selectedYear] || []}
                  adminUid={adminProfile.uid}
                  getIdToken={getIdToken}
                  onChanged={loadAllAdminData}
                />
              )}

              {activeMenu === 'participants' && (
                <ParticipantsAndEmailsTab
                  editions={editions}
                  selectedYear={selectedYear}
                  onSelectYear={setSelectedYear}
                  participants={participantsByYear[selectedYear] || []}
                  deletionRequests={deletionRequests}
                  settings={settings}
                  onChanged={loadAllAdminData}
                />
              )}

              {activeMenu === 'templates' && (
                <TemplatesStudioTab
                  templates={templates}
                  editions={editions}
                  selectedYear={selectedYear}
                  onChanged={loadAllAdminData}
                />
              )}

              {(activeMenu === 'settings' || activeMenu === 'admins') && (
                <SettingsAndAdminsTab
                  mode={activeMenu}
                  settings={settings}
                  admins={admins}
                  adminInvites={adminInvites}
                  currentAdmin={adminProfile}
                  isSuperAdmin={isSuperAdmin}
                  onChanged={loadAllAdminData}
                />
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
