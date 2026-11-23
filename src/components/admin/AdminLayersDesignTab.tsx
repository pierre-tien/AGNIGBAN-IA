import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Layers, Eye, EyeOff, Plus, Trash2, Palette, Check, RotateCcw, Undo2 } from 'lucide-react';
import { apiFetch } from '../../api';
import { useAuth } from '../../authContext';
import { usePlatformConfig } from '../../platformConfigContext';
import type { DesignConfig, MapLayerConfig } from '../../types';

export function AdminMapLayersTab() {
  const { token } = useAuth();
  const { refreshPlatformConfig } = usePlatformConfig();
  const qc = useQueryClient();

  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newCat, setNewCat] = useState('risques');
  const [newColor, setNewColor] = useState('#d97706');
  const [newSource, setNewSource] = useState('Données locales');
  const [notice, setNotice] = useState<string | null>(null);

  const layersQuery = useQuery({
    queryKey: ['admin-map-layers'],
    queryFn: () => apiFetch<{ layers: MapLayerConfig[] }>('/api/admin/map-layers', {}, token)
  });

  const toggleVisibility = async (layer: MapLayerConfig) => {
    await apiFetch(
      `/api/admin/map-layers/${layer.id}`,
      {
        method: 'PUT',
        body: JSON.stringify({ is_visible: layer.is_visible === 1 ? false : true })
      },
      token
    );
    qc.invalidateQueries({ queryKey: ['admin-map-layers'] });
    refreshPlatformConfig();
  };

  const updateOrderOrColor = async (layer: MapLayerConfig, patch: Partial<{ color: string; display_order: number }>) => {
    await apiFetch(`/api/admin/map-layers/${layer.id}`, { method: 'PUT', body: JSON.stringify(patch) }, token);
    qc.invalidateQueries({ queryKey: ['admin-map-layers'] });
    refreshPlatformConfig();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setNotice(null);
    try {
      await apiFetch(
        '/api/admin/map-layers',
        {
          method: 'POST',
          body: JSON.stringify({
            id: newId.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '-'),
            name: newName,
            description: newDesc,
            category: newCat,
            layer_type: 'markers',
            color: newColor,
            source_name: newSource,
            display_order: (layersQuery.data?.layers.length ?? 8) + 1
          })
        },
        token
      );
      setNewId('');
      setNewName('');
      setNewDesc('');
      setNotice('Nouvelle couche ajoutée et synchronisée sur la carte.');
      qc.invalidateQueries({ queryKey: ['admin-map-layers'] });
      refreshPlatformConfig();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Erreur lors de la création.');
    }
  };

  const handleDelete = async (id: string) => {
    await apiFetch(`/api/admin/map-layers/${id}`, { method: 'DELETE' }, token);
    qc.invalidateQueries({ queryKey: ['admin-map-layers'] });
    refreshPlatformConfig();
  };

  const layers = layersQuery.data?.layers ?? [];

  return (
    <div className="space-y-6">
      <div className="earth-card rounded-xl border p-5 space-y-4">
        <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
          <Layers className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
          <span>Couches cartographiques actives ({layers.length})</span>
        </h3>
        <div className="space-y-2.5">
          {layers.map((layer) => (
            <div
              key={layer.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-900/15 bg-white/75 p-3.5 dark:border-emerald-500/20 dark:bg-[#061a12]"
            >
              <div className="flex items-center gap-3 min-w-0">
                <input
                  type="color"
                  value={layer.color}
                  onChange={(e) => updateOrderOrColor(layer, { color: e.target.value })}
                  aria-label={`Couleur de ${layer.name}`}
                  className="h-7 w-7 cursor-pointer rounded border-0 bg-transparent"
                />
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-emerald-950 dark:text-white truncate">{layer.name}</div>
                  <div className="text-[11px] text-emerald-800/75 dark:text-emerald-200/75 truncate">
                    {layer.description} · Catégorie : {layer.category} · Source : {layer.source_name}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleVisibility(layer)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold ${
                    layer.is_visible === 1
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                  }`}
                >
                  {layer.is_visible === 1 ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                  <span>{layer.is_visible === 1 ? 'Visible' : 'Masquée'}</span>
                </button>
                {!layer.id.startsWith('layer-adm') && (
                  <button
                    type="button"
                    onClick={() => handleDelete(layer.id)}
                    aria-label={`Supprimer ${layer.name}`}
                    className="rounded-lg p-1.5 text-red-700 hover:bg-red-50 dark:text-red-300 dark:hover:bg-red-900/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>

      <form onSubmit={handleCreate} className="earth-card rounded-xl border p-5 space-y-3 text-xs">
        <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white flex items-center gap-1.5">
          <Plus className="h-4 w-4" />
          <span>Ajouter une nouvelle couche thématique</span>
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <input
            required
            value={newId}
            onChange={(e) => setNewId(e.target.value)}
            placeholder="Identifiant (ex. layer-hydraulique)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            required
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom affiché"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            required
            value={newCat}
            onChange={(e) => setNewCat(e.target.value)}
            placeholder="Catégorie (ex. sante, marche, risques)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            required
            value={newDesc}
            onChange={(e) => setNewDesc(e.target.value)}
            placeholder="Description courte"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 md:col-span-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={newColor}
              onChange={(e) => setNewColor(e.target.value)}
              className="h-8 w-10 rounded cursor-pointer"
            />
            <input
              required
              value={newSource}
              onChange={(e) => setNewSource(e.target.value)}
              placeholder="Source"
              className="flex-1 rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </div>
        </div>
        {notice && <p className="text-emerald-700 dark:text-amber-300 font-medium">{notice}</p>}
        <button
          type="submit"
          className="rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white hover:bg-emerald-600"
        >
          Enregistrer la couche
        </button>
      </form>
    </div>
  );
}

export function AdminDesignTab() {
  const { token } = useAuth();
  const { refreshPlatformConfig } = usePlatformConfig();
  const qc = useQueryClient();

  const designQuery = useQuery({
    queryKey: ['admin-design'],
    queryFn: () =>
      apiFetch<{
        draft: DesignConfig;
        published: DesignConfig;
        versions: Array<{ id: number; note: string; created_at: string }>;
      }>('/api/admin/design', {}, token)
  });

  const [draft, setDraft] = useState<DesignConfig | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (designQuery.data?.draft) {
      setDraft(designQuery.data.draft);
    }
  }, [designQuery.data]);

  if (!draft) return <div className="text-xs p-4">Chargement de l’éditeur de design…</div>;

  const saveDraft = async () => {
    setMessage(null);
    setError(null);
    try {
      await apiFetch('/api/admin/design', { method: 'PUT', body: JSON.stringify(draft) }, token);
      setMessage('Brouillon enregistré. Cliquez sur « Publier en production » pour l’appliquer au site.');
      qc.invalidateQueries({ queryKey: ['admin-design'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de validation du design.');
    }
  };

  const publishDraft = async () => {
    setMessage(null);
    setError(null);
    try {
      await apiFetch('/api/admin/design', { method: 'PUT', body: JSON.stringify(draft) }, token);
      await apiFetch('/api/admin/design/publish', { method: 'POST', body: JSON.stringify({ note: 'Publication via Control Center' }) }, token);
      setMessage('Design publié sur toute la plateforme avec sauvegarde de version.');
      qc.invalidateQueries({ queryKey: ['admin-design'] });
      refreshPlatformConfig();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Publication refusée.');
    }
  };

  const discardDraft = async () => {
    await apiFetch('/api/admin/design/discard', { method: 'POST' }, token);
    qc.invalidateQueries({ queryKey: ['admin-design'] });
    setMessage('Brouillon réinitialisé à la version publiée actuelle.');
  };

  const rollbackVersion = async (versionId: number) => {
    await apiFetch('/api/admin/design/rollback', { method: 'POST', body: JSON.stringify({ version_id: versionId }) }, token);
    qc.invalidateQueries({ queryKey: ['admin-design'] });
    refreshPlatformConfig();
    setMessage('Version précédente restaurée et publiée.');
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Form Controls */}
        <div className="earth-card rounded-xl border p-5 space-y-4 text-xs">
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Palette className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Identité, thème & bannières (Brouillon sécurisé sans HTML brut)</span>
          </h3>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-semibold">Nom de la plateforme</span>
              <input
                value={draft.site_name}
                onChange={(e) => setDraft({ ...draft, site_name: e.target.value })}
                className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold">Typographie principale</span>
              <select
                value={draft.font_family}
                onChange={(e) => setDraft({ ...draft, font_family: e.target.value as DesignConfig['font_family'] })}
                className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
              >
                <option value="Plus Jakarta Sans">Plus Jakarta Sans</option>
                <option value="Inter">Inter</option>
                <option value="Space Grotesk">Space Grotesk</option>
                <option value="IBM Plex Sans">IBM Plex Sans</option>
              </select>
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-semibold">Slogan territorial</span>
            <input
              value={draft.slogan}
              onChange={(e) => setDraft({ ...draft, slogan: e.target.value })}
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold">URL du logo (https:// ou chemin local /src/...)</span>
            <input
              value={draft.logo_url}
              onChange={(e) => setDraft({ ...draft, logo_url: e.target.value })}
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </label>

          <div className="grid grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="font-semibold block">Couleur primaire</span>
              <input
                type="color"
                value={draft.primary_color}
                onChange={(e) => setDraft({ ...draft, primary_color: e.target.value })}
                className="h-9 w-full rounded cursor-pointer"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Accent doré</span>
              <input
                type="color"
                value={draft.secondary_color}
                onChange={(e) => setDraft({ ...draft, secondary_color: e.target.value })}
                className="h-9 w-full rounded cursor-pointer"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold block">Boutons d’action</span>
              <input
                type="color"
                value={draft.button_color}
                onChange={(e) => setDraft({ ...draft, button_color: e.target.value })}
                className="h-9 w-full rounded cursor-pointer"
              />
            </label>
          </div>

          <div className="space-y-2 border-t border-emerald-900/10 pt-3 dark:border-emerald-500/20">
            <label className="inline-flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={draft.banner_enabled}
                onChange={(e) => setDraft({ ...draft, banner_enabled: e.target.checked })}
              />
              <span>Afficher une bannière d’information publique en haut de l’espace</span>
            </label>
            <input
              value={draft.banner_text}
              onChange={(e) => setDraft({ ...draft, banner_text: e.target.value })}
              placeholder="Message de la bannière…"
              className="w-full rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
            />
          </div>

          {message && (
            <div className="rounded-lg bg-emerald-50 p-2.5 text-emerald-900 dark:bg-emerald-900/45 dark:text-emerald-100">
              {message}
            </div>
          )}
          {error && (
            <div className="rounded-lg bg-red-50 p-2.5 text-red-900 dark:bg-red-950/45 dark:text-red-200">{error}</div>
          )}

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={saveDraft}
              className="rounded-lg border border-emerald-700/40 px-3 py-2 font-semibold text-emerald-900 hover:bg-emerald-50 dark:text-emerald-100 dark:hover:bg-emerald-900/50"
            >
              Enregistrer le brouillon
            </button>
            <button
              type="button"
              onClick={publishDraft}
              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-600"
            >
              <Check className="h-3.5 w-3.5" />
              <span>Publier en production</span>
            </button>
            <button
              type="button"
              onClick={discardDraft}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/15 px-3 py-2 font-medium dark:border-emerald-500/25"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>Annuler brouillon</span>
            </button>
          </div>
        </div>

        {/* Live Preview + Version Rollback */}
        <div className="space-y-4">
          <div className="earth-card rounded-xl border p-5 space-y-3">
            <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white">
              Aperçu en direct avant publication
            </h4>
            <div
              style={{ fontFamily: draft.font_family }}
              className="rounded-xl border border-emerald-500/30 bg-[#072017] p-4 text-white space-y-3"
            >
              <div className="flex items-center justify-between border-b border-emerald-500/20 pb-2.5">
                <div className="flex items-center gap-2">
                  <img
                    src={draft.logo_url}
                    alt="Aperçu logo"
                    className="h-8 w-8 rounded-lg object-cover"
                  />
                  <div>
                    <div className="text-sm font-bold">{draft.site_name}</div>
                    <div className="text-[10px] text-emerald-200/80">{draft.slogan}</div>
                  </div>
                </div>
                <span
                  style={{ backgroundColor: draft.button_color }}
                  className="rounded-lg px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Action
                </span>
              </div>
              {draft.banner_enabled && draft.banner_text && (
                <div
                  style={{ borderColor: draft.secondary_color }}
                  className="rounded-lg border bg-emerald-950/60 px-3 py-1.5 text-[11px] text-amber-200"
                >
                  {draft.banner_text}
                </div>
              )}
              <div className="flex gap-3 text-[11px] text-emerald-100/85">
                <span>{draft.nav_labels.map}</span>
                <span>{draft.nav_labels.territories}</span>
                <span>{draft.nav_labels.compare}</span>
                <span>{draft.nav_labels.assistant}</span>
              </div>
            </div>
          </div>

          <div className="earth-card rounded-xl border p-5 space-y-2.5">
            <h4 className="font-display text-sm font-bold text-emerald-950 dark:text-white">
              Historique des publications (Rollback)
            </h4>
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {(designQuery.data?.versions ?? []).map((v) => (
                <div
                  key={v.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-emerald-900/10 bg-white/70 px-3 py-2 text-xs dark:border-emerald-500/20 dark:bg-[#061811]"
                >
                  <div>
                    <div className="font-semibold">{v.note || `Snapshot #${v.id}`}</div>
                    <div className="text-[10px] text-emerald-800/70 dark:text-emerald-200/70">{v.created_at}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => rollbackVersion(v.id)}
                    className="inline-flex items-center gap-1 rounded-md border border-emerald-600/35 px-2.5 py-1 text-[11px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-900/50"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Restaurer</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
