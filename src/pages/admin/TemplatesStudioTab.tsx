import React, { useEffect, useState } from 'react';
import { Timestamp } from 'firebase/firestore';
import { Archive, Loader2, Plus, Save, Upload } from 'lucide-react';
import { PosterCanvasPreview } from '../../components/PosterCanvasPreview';
import {
  BUILT_IN_TEMPLATES,
  INITIAL_EDITION_2026,
  MCA_MOTTO,
  OFFICIAL_MCA_LOGO_URL,
  POSTER_DIMENSIONS,
} from '../../constants/mca';
import { generateDocId } from '../../lib/crypto';
import {
  savePosterTemplate,
  updateEdition,
  uploadGraphicAsset,
} from '../../services/firestoreService';
import {
  Edition,
  PosterFormat,
  PosterTemplate,
  PosterZoneConfig,
  PosterZonesMap,
} from '../../types';

interface TemplatesStudioProps {
  templates: PosterTemplate[];
  editions: Edition[];
  selectedYear: string;
  onChanged: () => Promise<void>;
}

type TextZoneKey = Exclude<keyof PosterZonesMap, 'logo'>;

const ZONE_LABELS: Record<keyof PosterZonesMap, string> = {
  logo: 'Logo officiel MCA',
  title: "Titre (MON VERSET DE L'ANNÉE)",
  year: 'Année',
  participantName: 'Nom du participant',
  individualVerse: 'Verset individuel',
  verseReference: 'Référence biblique',
  annualTheme: 'Thème annuel',
  baseVerse: "Verset de base (rappel)",
  motto: 'Devise MCA',
};

const FONT_FAMILIES: PosterZoneConfig['fontFamily'][] = [
  'Playfair Display',
  'Cormorant Garamond',
  'Cinzel',
  'Lora',
  'Plus Jakarta Sans',
];

export function TemplatesStudioTab({
  templates,
  editions,
  selectedYear,
  onChanged,
}: TemplatesStudioProps) {
  const [selectedId, setSelectedId] = useState<string>(templates[0]?.id || 'mca-classic-square');
  const [draft, setDraft] = useState<PosterTemplate | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [activeZone, setActiveZone] = useState<keyof PosterZonesMap>('individualVerse');

  const [uploadingBg, setUploadingBg] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [assignYear, setAssignYear] = useState(selectedYear);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setAssignYear(selectedYear);
  }, [selectedYear]);

  useEffect(() => {
    if (isNew) return;
    const found = templates.find((t) => t.id === selectedId) || templates[0];
    if (found) {
      setDraft(JSON.parse(JSON.stringify(found)) as PosterTemplate);
      setSelectedId(found.id);
    } else if (!draft) {
      setDraft({
        ...BUILT_IN_TEMPLATES[0],
        createdAt: Timestamp.now(),
        updatedAt: Timestamp.now(),
      });
    }
  }, [templates, selectedId, isNew]);

  const activeEdition = editions.find((e) => e.year === assignYear) || editions[0];

  const handleNewTemplate = (format: PosterFormat) => {
    const baseSpec =
      BUILT_IN_TEMPLATES.find((t) => t.format === format) || BUILT_IN_TEMPLATES[0];
    const dims = POSTER_DIMENSIONS[format];
    const freshId = generateDocId('tpl');
    setIsNew(true);
    setSelectedId(freshId);
    setDraft({
      ...JSON.parse(JSON.stringify(baseSpec)),
      id: freshId,
      name: `Nouveau modèle MCA (${format})`,
      format,
      width: dims.width,
      height: dims.height,
      isDefault: false,
      archived: false,
      createdAt: Timestamp.now(),
      updatedAt: Timestamp.now(),
    });
    setFeedback(null);
  };

  const handleFormatChange = (format: PosterFormat) => {
    if (!draft) return;
    const dims = POSTER_DIMENSIONS[format];
    setDraft({
      ...draft,
      format,
      width: dims.width,
      height: dims.height,
    });
  };

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    setUploadingBg(true);
    setFeedback(null);
    try {
      const url = await uploadGraphicAsset(file, 'templates');
      setDraft({
        ...draft,
        backgroundType: 'image',
        backgroundImageUrl: url,
      });
      setFeedback({ type: 'ok', text: 'Image de fond importée sur Firebase Storage.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Échec de l'importation de l'image.",
      });
    } finally {
      setUploadingBg(false);
    }
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !draft) return;
    setUploadingLogo(true);
    setFeedback(null);
    try {
      const url = await uploadGraphicAsset(file, 'logos');
      setDraft({ ...draft, logoUrl: url });
      setFeedback({ type: 'ok', text: 'Version officielle du logo importée.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Échec de l'importation du logo.",
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  const updateTextZone = (key: TextZoneKey, patch: Partial<PosterZoneConfig>) => {
    if (!draft) return;
    setDraft({
      ...draft,
      zones: {
        ...draft.zones,
        [key]: {
          ...draft.zones[key],
          ...patch,
        },
      },
    });
  };

  const handleSave = async () => {
    if (!draft) return;
    setSaving(true);
    setFeedback(null);
    try {
      await savePosterTemplate(
        {
          id: draft.id,
          name: draft.name,
          format: draft.format,
          width: draft.width,
          height: draft.height,
          backgroundType: draft.backgroundType,
          presetStyle: draft.presetStyle,
          backgroundImageUrl: draft.backgroundImageUrl,
          backgroundColor: draft.backgroundColor,
          accentColor: draft.accentColor,
          secondaryColor: draft.secondaryColor,
          logoUrl: draft.logoUrl,
          zones: draft.zones,
          isDefault: draft.isDefault,
          archived: draft.archived,
        },
        isNew
      );
      setIsNew(false);
      await onChanged();
      setFeedback({ type: 'ok', text: `Modèle « ${draft.name} » enregistré dans Firestore.` });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Erreur d'enregistrement du modèle.",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAssignToEdition = async () => {
    if (!draft || !assignYear) return;
    setSaving(true);
    setFeedback(null);
    try {
      if (isNew) {
        await handleSave();
      }
      await updateEdition(assignYear, { templateId: draft.id });
      await onChanged();
      setFeedback({
        type: 'ok',
        text: `Modèle « ${draft.name} » associé à l'édition ${assignYear}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : "Impossible d'associer ce modèle.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (!draft) return null;

  const isLogoSelected = activeZone === 'logo';
  const currentTextZone = !isLogoSelected ? draft.zones[activeZone] : null;

  return (
    <div className="space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-stone-200">
        <div>
          <h1 className="font-editorial text-2xl sm:text-3xl font-bold text-[#0B1B3B]">
            Bibliothèque des modèles graphiques
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Importez des fonds PNG/JPEG, positionnez chaque zone de texte et prévisualisez en direct.
            Les anciens modèles sont conservés pour préserver l&apos;historique des éditions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['1:1', '4:5', '16:9', 'A4'] as PosterFormat[]).map((fmt) => (
            <button
              key={fmt}
              type="button"
              onClick={() => handleNewTemplate(fmt)}
              className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-[#0B1B3B] cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 text-[#B88A1E]" />
              Créer {fmt}
            </button>
          ))}
        </div>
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

      {/* Template Selector Strip */}
      <div className="flex flex-wrap items-center gap-2">
        {templates.map((tpl) => (
          <button
            key={tpl.id}
            type="button"
            onClick={() => {
              setIsNew(false);
              setSelectedId(tpl.id);
              setFeedback(null);
            }}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap ${
              !isNew && selectedId === tpl.id
                ? 'bg-[#0B1B3B] text-white border-[#0B1B3B]'
                : 'bg-white text-slate-700 border-stone-200 hover:border-[#B88A1E]'
            }`}
          >
            {tpl.name} · {tpl.format}
            {tpl.archived ? ' (Archivé)' : ''}
          </button>
        ))}
      </div>

      {/* Main Split: Left Studio Controls / Right Live Canvas Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-5 space-y-5">
          {/* General Template Settings */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
              Configuration du modèle
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nom du modèle</label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Format</label>
                <select
                  value={draft.format}
                  onChange={(e) => handleFormatChange(e.target.value as PosterFormat)}
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                >
                  {(Object.keys(POSTER_DIMENSIONS) as PosterFormat[]).map((f) => (
                    <option key={f} value={f}>
                      {POSTER_DIMENSIONS[f].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Type de fond</label>
                <select
                  value={draft.backgroundType}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      backgroundType: e.target.value as PosterTemplate['backgroundType'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                >
                  <option value="preset">Style institutionnel MCA</option>
                  <option value="image">Image importée (PNG/JPEG)</option>
                  <option value="solid">Couleur unie</option>
                </select>
              </div>
            </div>

            {draft.backgroundType === 'preset' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Style institutionnel
                </label>
                <select
                  value={draft.presetStyle || 'mca_ivory_gold'}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      presetStyle: e.target.value as PosterTemplate['presetStyle'],
                    })
                  }
                  className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white"
                >
                  <option value="mca_ivory_gold">Blanc &amp; Or Archival</option>
                  <option value="mca_ribbon_classic">Ruban Doré MCA (Classique)</option>
                  <option value="mca_navy_royal">Bleu Profond Royal &amp; Or</option>
                  <option value="mca_archival_a4">Certificat A4 Imprimable</option>
                </select>
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-stone-300 hover:border-[#B88A1E] text-xs font-semibold text-slate-700 cursor-pointer">
                {uploadingBg ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#B88A1E]" />
                )}
                Importer fond PNG/JPEG
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleUploadBg}
                  className="hidden"
                />
              </label>

              <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border border-dashed border-stone-300 hover:border-[#B88A1E] text-xs font-semibold text-slate-700 cursor-pointer">
                {uploadingLogo ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5 text-[#0B1B3B]" />
                )}
                Importer logo MCA
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  onChange={handleUploadLogo}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Fond</label>
                <input
                  type="color"
                  value={draft.backgroundColor}
                  onChange={(e) => setDraft({ ...draft, backgroundColor: e.target.value })}
                  className="w-full h-9 rounded border border-stone-300 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Or / Accent</label>
                <input
                  type="color"
                  value={draft.accentColor}
                  onChange={(e) => setDraft({ ...draft, accentColor: e.target.value })}
                  className="w-full h-9 rounded border border-stone-300 cursor-pointer"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Secondaire</label>
                <input
                  type="color"
                  value={draft.secondaryColor || '#0B1B3B'}
                  onChange={(e) => setDraft({ ...draft, secondaryColor: e.target.value })}
                  className="w-full h-9 rounded border border-stone-300 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Independent Zone Editor */}
          <div className="bg-white border border-stone-200 rounded-xl p-5 space-y-4">
            <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
              Zones dynamiques indépendantes
            </h2>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Sélectionner une zone à ajuster
              </label>
              <select
                value={activeZone}
                onChange={(e) => setActiveZone(e.target.value as keyof PosterZonesMap)}
                className="w-full px-3 py-2 rounded-lg border border-stone-300 text-sm bg-white font-medium"
              >
                {(Object.keys(ZONE_LABELS) as (keyof PosterZonesMap)[]).map((k) => (
                  <option key={k} value={k}>
                    {ZONE_LABELS[k]}
                  </option>
                ))}
              </select>
            </div>

            {isLogoSelected ? (
              <div className="space-y-3 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={draft.zones.logo.visible}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        zones: {
                          ...draft.zones,
                          logo: { ...draft.zones.logo, visible: e.target.checked },
                        },
                      })
                    }
                  />
                  Afficher le logo officiel MCA (proportions originales verrouillées)
                </label>

                <div className="grid grid-cols-3 gap-3 text-xs">
                  <div>
                    <label className="block text-slate-600 mb-1">Position X ({draft.zones.logo.x}%)</label>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={draft.zones.logo.x}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          zones: {
                            ...draft.zones,
                            logo: { ...draft.zones.logo, x: Number(e.target.value) },
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Position Y ({draft.zones.logo.y}%)</label>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={draft.zones.logo.y}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          zones: {
                            ...draft.zones,
                            logo: { ...draft.zones.logo, y: Number(e.target.value) },
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Taille ({draft.zones.logo.size}%)</label>
                    <input
                      type="range"
                      min={8}
                      max={32}
                      value={draft.zones.logo.size}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          zones: {
                            ...draft.zones,
                            logo: { ...draft.zones.logo, size: Number(e.target.value) },
                          },
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>
              </div>
            ) : currentTextZone ? (
              <div className="space-y-3.5 pt-1 text-xs">
                <label className="flex items-center gap-2 font-semibold text-slate-800">
                  <input
                    type="checkbox"
                    checked={currentTextZone.visible}
                    onChange={(e) =>
                      updateTextZone(activeZone as TextZoneKey, { visible: e.target.checked })
                    }
                  />
                  Zone visible sur l&apos;affiche
                </label>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Position X ({currentTextZone.x}%)</label>
                    <input
                      type="range"
                      min={5}
                      max={95}
                      value={currentTextZone.x}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, { x: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Position Y ({currentTextZone.y}%)</label>
                    <input
                      type="range"
                      min={5}
                      max={96}
                      value={currentTextZone.y}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, { y: Number(e.target.value) })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">
                      Largeur max ({currentTextZone.maxWidth}%)
                    </label>
                    <input
                      type="range"
                      min={20}
                      max={94}
                      value={currentTextZone.maxWidth}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, {
                          maxWidth: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">
                      Taille police ({currentTextZone.fontSize}px)
                    </label>
                    <input
                      type="range"
                      min={16}
                      max={72}
                      value={currentTextZone.fontSize}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, {
                          fontSize: Number(e.target.value),
                        })
                      }
                      className="w-full"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-slate-600 mb-1">Police</label>
                    <select
                      value={currentTextZone.fontFamily}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, {
                          fontFamily: e.target.value as PosterZoneConfig['fontFamily'],
                        })
                      }
                      className="w-full px-2.5 py-2 rounded-lg border border-stone-300 bg-white"
                    >
                      {FONT_FAMILIES.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Couleur du texte</label>
                    <input
                      type="color"
                      value={currentTextZone.color}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, { color: e.target.value })
                      }
                      className="w-full h-9 rounded border border-stone-300 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-slate-600 mb-1">Alignement</label>
                    <select
                      value={currentTextZone.align}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, {
                          align: e.target.value as PosterZoneConfig['align'],
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-stone-300 bg-white"
                    >
                      <option value="left">Gauche</option>
                      <option value="center">Centré</option>
                      <option value="right">Droite</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-slate-600 mb-1">Graisse</label>
                    <select
                      value={currentTextZone.fontWeight}
                      onChange={(e) =>
                        updateTextZone(activeZone as TextZoneKey, {
                          fontWeight: e.target.value as PosterZoneConfig['fontWeight'],
                        })
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-stone-300 bg-white"
                    >
                      <option value="400">Normal</option>
                      <option value="600">Semi-gras</option>
                      <option value="700">Gras</option>
                    </select>
                  </div>
                  <div className="flex items-end pb-1">
                    <label className="flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(currentTextZone.italic)}
                        onChange={(e) =>
                          updateTextZone(activeZone as TextZoneKey, { italic: e.target.checked })
                        }
                      />
                      Italique
                    </label>
                  </div>
                </div>
              </div>
            ) : null}

            {/* Save & Assign Controls */}
            <div className="pt-4 border-t border-stone-200 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleSave}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#0B1B3B] hover:bg-[#162B54] text-white text-xs font-semibold cursor-pointer"
                >
                  {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  Enregistrer le modèle
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setDraft({ ...draft, archived: !draft.archived })}
                  className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-lg border border-stone-300 hover:bg-stone-50 text-xs font-semibold text-slate-700 cursor-pointer"
                >
                  <Archive className="w-3.5 h-3.5" />
                  {draft.archived ? 'Désarchiver' : 'Archiver'}
                </button>
              </div>

              {editions.length > 0 && (
                <div className="flex items-center gap-2">
                  <select
                    value={assignYear}
                    onChange={(e) => setAssignYear(e.target.value)}
                    className="px-3 py-2 rounded-lg border border-stone-300 text-xs bg-white font-medium"
                  >
                    {editions.map((ed) => (
                      <option key={ed.year} value={ed.year}>
                        Édition {ed.year}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={saving}
                    onClick={handleAssignToEdition}
                    className="flex-1 px-3 py-2 rounded-lg border border-[#B88A1E] text-[#0B1B3B] hover:bg-amber-50 text-xs font-semibold cursor-pointer"
                  >
                    Définir pour l&apos;édition {assignYear}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Right Live Canvas Preview */}
        <div className="xl:col-span-7 bg-white border border-stone-200 rounded-xl p-5 sm:p-6">
          <div className="pb-4 border-b border-stone-200 mb-4">
            <h2 className="font-editorial text-lg font-bold text-[#0B1B3B]">
              Prévisualisation en direct (Canvas HD)
            </h2>
            <p className="text-xs text-slate-500">
              Exemple d&apos;aperçu avec le logo officiel MCA et un verset individuel distinct du
              verset de base.
            </p>
          </div>
          <PosterCanvasPreview
            template={draft}
            data={{
              editionTitle: activeEdition?.title || INITIAL_EDITION_2026.title,
              year: activeEdition?.year || '2026',
              participantName: 'Clément Mbakop',
              annualTheme: activeEdition?.theme || INITIAL_EDITION_2026.theme,
              individualVerse:
                "L'Éternel ordonnera à la bénédiction d'être avec toi dans tes greniers et dans toutes tes entreprises.",
              verseReference: 'Deutéronome 28:8',
              verseTranslation: 'Louis Segond 1910 (LSG)',
              baseVerseReference: activeEdition?.baseVerseReference || 'Josué 1:3',
              motto: MCA_MOTTO,
              logoUrl: draft.logoUrl || OFFICIAL_MCA_LOGO_URL,
            }}
            fileNamePrefix={`MCA-Apercu-${draft.id}`}
          />
        </div>
      </div>
    </div>
  );
}
