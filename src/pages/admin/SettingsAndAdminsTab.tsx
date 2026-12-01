import React, { useEffect, useState } from 'react';
import {
  Loader2,
  RotateCcw,
  Save,
  Shield,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react';
import {
  BIBLE_TRANSLATIONS,
  DEFAULT_PRIVACY_POLICY_FR,
  MCA_MOTTO,
  MCA_ORGANIZATION_NAME,
  OFFICIAL_MCA_LOGO_URL,
} from '../../constants/mca';
import {
  createAdminInvite,
  deleteAdminInvite,
  removeAdminUser,
  saveGeneralSettings,
  updateAdminUser,
  uploadGraphicAsset,
} from '../../services/firestoreService';
import { AdminInvite, AdminRole, AdminUser, GeneralSettings } from '../../types';

interface SettingsAndAdminsProps {
  mode: 'settings' | 'admins';
  settings: GeneralSettings | null;
  admins: AdminUser[];
  adminInvites: AdminInvite[];
  currentAdmin: AdminUser;
  isSuperAdmin: boolean;
  onChanged: () => Promise<void>;
}

export function SettingsAndAdminsTab({
  mode,
  settings,
  admins,
  adminInvites,
  currentAdmin,
  isSuperAdmin,
  onChanged,
}: SettingsAndAdminsProps) {
  // General settings state
  const [orgName, setOrgName] = useState(MCA_ORGANIZATION_NAME);
  const [motto, setMotto] = useState(MCA_MOTTO);
  const [logoUrl, setLogoUrl] = useState(OFFICIAL_MCA_LOGO_URL);
  const [defaultTrans, setDefaultTrans] = useState<string>(BIBLE_TRANSLATIONS[0]);
  const [contactEmail, setContactEmail] = useState('');
  const [privacyPolicy, setPrivacyPolicy] = useState(DEFAULT_PRIVACY_POLICY_FR);
  const [uploadingLogo, setUploadingLogo] = useState(false);

  // Admin invite form
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<AdminRole>('ADMIN');

  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!settings) return;
    setOrgName(settings.organizationName || MCA_ORGANIZATION_NAME);
    setMotto(settings.motto || MCA_MOTTO);
    setLogoUrl(settings.officialLogoUrl || OFFICIAL_MCA_LOGO_URL);
    setDefaultTrans(settings.defaultTranslation || BIBLE_TRANSLATIONS[0]);
    setContactEmail(settings.contactEmail || '');
    setPrivacyPolicy(settings.privacyPolicyText || DEFAULT_PRIVACY_POLICY_FR);
  }, [settings]);

  const handleUploadNewOfficialLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingLogo(true);
    setFeedback(null);
    try {
      const url = await uploadGraphicAsset(file, 'logos');
      setLogoUrl(url);
      setFeedback({
        type: 'ok',
        text: 'Nouvelle version officielle du logo chargée. Cliquez sur « Enregistrer » pour appliquer sur tout le site.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Échec de l'importation du logo.",
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await saveGeneralSettings(
        {
          organizationName: orgName,
          motto,
          officialLogoUrl: logoUrl,
          defaultTranslation: defaultTrans,
          privacyPolicyText: privacyPolicy,
          contactEmail,
        },
        currentAdmin.uid
      );
      await onChanged();
      setFeedback({
        type: 'ok',
        text: 'Paramètres généraux de la MCA enregistrés dans Firestore.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Erreur d'enregistrement.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleInviteAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFeedback(null);
    try {
      await createAdminInvite({
        email: inviteEmail,
        displayName: inviteName,
        role: inviteRole,
        invitedBy: currentAdmin.uid,
      });
      setInviteEmail('');
      setInviteName('');
      setInviteRole('ADMIN');
      await onChanged();
      setFeedback({
        type: 'ok',
        text: "Invitation enregistrée. L'administrateur invité obtiendra automatiquement son rôle lors de sa connexion Google vérifiée.",
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Impossible d'envoyer l'invitation.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAdminActive = async (adm: AdminUser) => {
    setSaving(true);
    setFeedback(null);
    try {
      await updateAdminUser(adm.uid, { active: !adm.active });
      await onChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur de mise à jour.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleToggleAdminRole = async (adm: AdminUser) => {
    setSaving(true);
    setFeedback(null);
    try {
      const nextRole: AdminRole = adm.role === 'SUPER_ADMIN' ? 'ADMIN' : 'SUPER_ADMIN';
      await updateAdminUser(adm.uid, { role: nextRole });
      await onChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Erreur de changement de rôle.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAdmin = async (adm: AdminUser) => {
    setSaving(true);
    setFeedback(null);
    try {
      await removeAdminUser(adm.uid);
      await onChanged();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Impossible de retirer cet administrateur.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-7">
      <div className="pb-5 border-b border-stone-200">
        <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B]">
          {mode === 'settings' ? 'Paramètres généraux MCA' : 'Gestion des administrateurs'}
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          {mode === 'settings'
            ? 'Identité institutionnelle, logo officiel original, devise et politique de confidentialité.'
            : 'Contrôle d’accès par rôles (SUPER_ADMIN et ADMIN) via authentification Google vérifiée.'}
        </p>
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

      {/* ---------------- GENERAL SETTINGS ---------------- */}
      {mode === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="bg-white border border-stone-200 rounded-xl p-6 sm:p-8 space-y-6"
        >
          {/* Official MCA Logo Block */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 pb-6 border-b border-stone-200">
            <div className="w-28 h-28 rounded-xl border border-stone-200 bg-white p-2 flex items-center justify-center shrink-0">
              <img
                src={logoUrl}
                alt="Logo officiel MCA"
                referrerPolicy="no-referrer"
                className="max-w-full max-h-full object-contain"
              />
            </div>
            <div className="space-y-2.5">
              <p className="text-sm font-bold text-[#0B1B3B]">Logo officiel MCA</p>
              <p className="text-xs text-slate-600 max-w-xl leading-relaxed">
                Le fichier original officiel de la MCA est utilisé intact dans l&apos;en-tête, les
                pages publiques et les affiches Canvas sans altération ni déformation. Remplacez-le
                uniquement si vous disposez d&apos;une nouvelle version officielle.
              </p>
              <div className="flex flex-wrap items-center gap-2.5 pt-1">
                <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-[#0B1B3B] cursor-pointer">
                  {uploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-[#B88A1E]" />
                  )}
                  Remplacer par une nouvelle version officielle
                  <input
                    type="file"
                    accept="image/png,image/jpeg"
                    onChange={handleUploadNewOfficialLogo}
                    className="hidden"
                  />
                </label>
                {logoUrl !== OFFICIAL_MCA_LOGO_URL && (
                  <button
                    type="button"
                    onClick={() => setLogoUrl(OFFICIAL_MCA_LOGO_URL)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-200 text-xs font-medium text-slate-600 hover:bg-stone-50 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    Restaurer le logo original
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Nom de l&apos;institution
              </label>
              <input
                type="text"
                required
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Devise officielle MCA
              </label>
              <input
                type="text"
                required
                value={motto}
                onChange={(e) => setMotto(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm font-semibold"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Traduction biblique par défaut
              </label>
              <select
                value={defaultTrans}
                onChange={(e) => setDefaultTrans(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm bg-white"
              >
                {BIBLE_TRANSLATIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Adresse e-mail de contact institutionnel
              </label>
              <input
                type="email"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                placeholder="contact@mca.org"
                className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Texte de la politique de confidentialité (affiché sur /confidentialite)
            </label>
            <textarea
              rows={8}
              required
              value={privacyPolicy}
              onChange={(e) => setPrivacyPolicy(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm leading-relaxed"
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-sm font-semibold cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              Enregistrer les paramètres
            </button>
          </div>
        </form>
      )}

      {/* ---------------- ADMINS MANAGEMENT ---------------- */}
      {mode === 'admins' && (
        <div className="space-y-6">
          {!isSuperAdmin && (
            <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-sm text-amber-950">
              Votre rôle actuel est <strong>ADMIN</strong>. Seul un <strong>SUPER_ADMIN</strong>{' '}
              peut inviter, modifier les rôles ou révoquer d&apos;autres administrateurs.
            </div>
          )}

          {isSuperAdmin && (
            <form
              onSubmit={handleInviteAdmin}
              className="bg-white border border-stone-200 rounded-xl p-6 space-y-4"
            >
              <div className="flex items-center gap-2 text-[#0B1B3B]">
                <UserPlus className="w-5 h-5 text-[#B88A1E]" />
                <h2 className="font-editorial text-lg font-bold">
                  Pré-autoriser un nouvel administrateur
                </h2>
              </div>
              <p className="text-xs text-slate-600">
                Aucun mot de passe universel n&apos;est utilisé : la personne invitée devra se
                connecter avec son compte Google vérifié correspondant exactement à cette adresse.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <input
                  type="text"
                  required
                  placeholder="Nom et prénoms"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  className="px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
                />
                <input
                  type="email"
                  required
                  placeholder="adresse@gmail.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="sm:col-span-2 px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm"
                />
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as AdminRole)}
                  className="px-3.5 py-2.5 rounded-lg border border-stone-300 text-sm bg-white font-medium"
                >
                  <option value="ADMIN">Rôle : ADMIN</option>
                  <option value="SUPER_ADMIN">Rôle : SUPER_ADMIN</option>
                </select>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Ajouter l&apos;autorisation
                </button>
              </div>
            </form>
          )}

          {/* Active Administrators List */}
          <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-stone-200">
              <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                Administrateurs enregistrés ({admins.length})
              </h2>
            </div>
            <div className="divide-y divide-stone-100">
              {admins.map((adm) => {
                const isSelf = adm.uid === currentAdmin.uid;
                return (
                  <div
                    key={adm.uid}
                    className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="font-semibold text-[#0B1B3B]">
                        {adm.displayName} {isSelf ? '(Vous)' : ''}
                      </p>
                      <p className="text-xs font-mono text-slate-500 mt-0.5">
                        {adm.email} · <strong>{adm.role}</strong> ·{' '}
                        {adm.active ? 'Actif' : 'Désactivé'}
                      </p>
                    </div>

                    {isSuperAdmin && !isSelf && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleAdminRole(adm)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <Shield className="w-3.5 h-3.5 text-[#B88A1E]" />
                          Basculer {adm.role === 'SUPER_ADMIN' ? 'ADMIN' : 'SUPER_ADMIN'}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleToggleAdminActive(adm)}
                          className="px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold text-slate-700 hover:bg-stone-50 cursor-pointer"
                        >
                          {adm.active ? 'Désactiver' : 'Réactiver'}
                        </button>
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleDeleteAdmin(adm)}
                          className="p-2 rounded-lg border border-stone-200 text-red-600 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pending Invitations */}
          {isSuperAdmin && adminInvites.length > 0 && (
            <div className="bg-white border border-stone-200 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-stone-200">
                <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
                  Invitations en attente de première connexion ({adminInvites.length})
                </h2>
              </div>
              <div className="divide-y divide-stone-100">
                {adminInvites.map((inv) => (
                  <div
                    key={inv.emailHash}
                    className="px-6 py-3.5 flex items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-800">{inv.displayName}</p>
                      <p className="text-xs font-mono text-slate-500">
                        {inv.email} · {inv.role}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={async () => {
                        await deleteAdminInvite(inv.emailHash);
                        await onChanged();
                      }}
                      className="text-xs font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Révoquer
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
