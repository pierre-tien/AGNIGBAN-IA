import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Upload,
  CheckCircle2,
  AlertCircle,
  Archive,
  RotateCcw,
  Globe,
  FileSpreadsheet,
  EyeOff,
  RefreshCw
} from 'lucide-react';
import { apiFetch } from '../../api';
import { useAuth } from '../../authContext';
import type { DatasetRecord } from '../../types';

export function AdminDatasetsTab() {
  const { token } = useAuth();
  const qc = useQueryClient();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<'csv' | 'geojson' | 'indicator_batch'>('csv');
  const [category, setCategory] = useState('sante');
  const [sourceName, setSourceName] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [referenceYear, setReferenceYear] = useState('2024');
  const [license, setLicense] = useState('Open Data');
  const [limits, setLimits] = useState('');
  const [rawPayload, setRawPayload] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [syncingPortals, setSyncingPortals] = useState(false);

  const listQuery = useQuery({
    queryKey: ['admin-datasets'],
    queryFn: () => apiFetch<{ datasets: DatasetRecord[] }>('/api/admin/datasets', {}, token)
  });

  const detailQuery = useQuery({
    queryKey: ['admin-dataset-detail', selectedId],
    enabled: Boolean(selectedId),
    queryFn: () =>
      apiFetch<{
        dataset: DatasetRecord;
        versions: Array<{ id: number; version_number: number; note: string; created_at: string }>;
      }>(`/api/admin/datasets/${selectedId}`, {}, token)
  });

  const handleFileRead = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.name.toLowerCase().endsWith('.geojson') || file.name.toLowerCase().endsWith('.json')) {
      setFormat('geojson');
    } else if (file.name.toLowerCase().endsWith('.csv')) {
      setFormat('csv');
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setRawPayload(reader.result);
    };
    reader.readAsText(file);
  };

  const handleImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch<{ dataset: DatasetRecord; validation: { valid: boolean; errors: string[]; rowCount: number } }>(
        '/api/admin/datasets',
        {
          method: 'POST',
          body: JSON.stringify({
            title,
            description,
            format,
            category,
            source_name: sourceName,
            source_url: sourceUrl,
            reference_year: referenceYear,
            license,
            limits,
            raw_payload: rawPayload
          })
        },
        token
      );
      setFeedback(
        res.validation.valid
          ? `Jeu de données importé et validé (${res.validation.rowCount} lignes/entités). Prêt pour publication.`
          : `Import enregistré en brouillon avec erreurs : ${res.validation.errors.join(' | ')}`
      );
      setTitle('');
      setDescription('');
      setRawPayload('');
      qc.invalidateQueries({ queryKey: ['admin-datasets'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’import.');
    }
  };

  const runAction = async (id: number, action: 'validate' | 'publish' | 'unpublish' | 'archive' | 'restore', body?: object) => {
    setError(null);
    setFeedback(null);
    try {
      await apiFetch(`/api/admin/datasets/${id}/${action}`, {
        method: 'POST',
        body: body ? JSON.stringify(body) : undefined
      }, token);
      setFeedback(`Action « ${action} » effectuée avec succès.`);
      qc.invalidateQueries({ queryKey: ['admin-datasets'] });
      qc.invalidateQueries({ queryKey: ['admin-dataset-detail', id] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action impossible.');
    }
  };

  const handlePortalSync = async () => {
    setSyncingPortals(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await apiFetch<{
        ok: boolean;
        syncedAt: string;
        portalStats: {
          geodataLayersCount: number;
          geodataIndicatorsCount: number;
          opendataTotalDatasets: number;
        };
        applied: { placesInserted: number; indicatorsUpserted: number; datasetsUpserted: number };
        warnings: string[];
      }>('/api/admin/sync-portals', { method: 'POST' }, token);

      const warnSuffix = res.warnings.length > 0 ? ` (${res.warnings.length} avertissement(s))` : '';
      setFeedback(
        `Synchronisation officielle réussie (${res.syncedAt.slice(0, 10)}) : ${res.applied.placesInserted} lieux géolocalisés, ${res.applied.indicatorsUpserted} indicateurs, ${res.portalStats.geodataLayersCount} couches geodata.gouv.tg et ${res.portalStats.opendataTotalDatasets} jeux opendata.gouv.tg référencés${warnSuffix}.`
      );
      qc.invalidateQueries({ queryKey: ['admin-datasets'] });
      qc.invalidateQueries({ queryKey: ['admin-dashboard'] });
      qc.invalidateQueries({ queryKey: ['sources-catalog'] });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de la synchronisation avec les portails officiels.');
    } finally {
      setSyncingPortals(false);
    }
  };

  const datasets = listQuery.data?.datasets ?? [];

  return (
    <div className="space-y-6">
      {/* Official Togo Portals Live Sync */}
      <div className="earth-card rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>Synchronisation officielle — geodata.gouv.tg & opendata.gouv.tg</span>
          </h3>
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75 mt-0.5 max-w-2xl">
            Collecte directe et sécurisée (HTTPS liste blanche) des catalogues PRISE/INSEED, formations sanitaires, lycées, marchés, agences CEET, ouvrages TdE et séries BEPC/scolarisation.
          </p>
        </div>
        <button
          type="button"
          onClick={handlePortalSync}
          disabled={syncingPortals}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${syncingPortals ? 'animate-spin' : ''}`} />
          <span>{syncingPortals ? 'Collecte en cours…' : 'Synchroniser les portails officiels'}</span>
        </button>
      </div>

      {/* Import Form */}
      <form onSubmit={handleImport} className="earth-card rounded-xl border p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white flex items-center gap-2">
              <Upload className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
              <span>Importer et valider un jeu de données (CSV ou GeoJSON)</span>
            </h3>
            <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75 mt-0.5">
              Chaque import est validé structurellement avant toute publication, avec conservation de l’historique des versions.
            </p>
          </div>
          <label className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-emerald-600/35 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 dark:bg-emerald-900/50 dark:text-emerald-100">
            <FileSpreadsheet className="h-3.5 w-3.5" />
            <span>Charger un fichier local</span>
            <input type="file" accept=".csv,.geojson,.json" onChange={handleFileRead} className="hidden" />
          </label>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <input
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Titre du jeu de données"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value as 'csv' | 'geojson' | 'indicator_batch')}
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          >
            <option value="csv">CSV structuré (; ou ,)</option>
            <option value="geojson">GeoJSON (FeatureCollection)</option>
            <option value="indicator_batch">Lot d’indicateurs (territory_code, category, label)</option>
          </select>
          <input
            required
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Thématique (ex. sante, energie)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            required
            value={sourceName}
            onChange={(e) => setSourceName(e.target.value)}
            placeholder="Organisme / Source (ex. INSEED)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            required
            value={referenceYear}
            onChange={(e) => setReferenceYear(e.target.value)}
            placeholder="Année de référence (ex. 2024)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            value={license}
            onChange={(e) => setLicense(e.target.value)}
            placeholder="Licence (ex. ODbL, Open Data)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <input
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Description et couverture géographique"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
          <input
            value={limits}
            onChange={(e) => setLimits(e.target.value)}
            placeholder="Limites méthodologiques connues (facultatif)"
            className="rounded-lg border border-emerald-900/15 bg-white/80 px-3 py-2 dark:border-emerald-500/25 dark:bg-[#051610]"
          />
        </div>

        <textarea
          required
          rows={4}
          value={rawPayload}
          onChange={(e) => setRawPayload(e.target.value)}
          placeholder="Collez ici vos lignes CSV (ex: code;nom;valeur) ou votre objet GeoJSON FeatureCollection..."
          className="w-full rounded-lg border border-emerald-900/15 bg-white/80 p-3 font-mono text-xs dark:border-emerald-500/25 dark:bg-[#051610]"
        />

        {feedback && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:bg-emerald-900/40 dark:text-emerald-100">
            {feedback}
          </div>
        )}
        {error && (
          <div className="rounded-lg border border-red-400/50 bg-red-50 px-3 py-2 text-xs text-red-900 dark:bg-red-950/50 dark:text-red-200">
            {error}
          </div>
        )}

        <button
          type="submit"
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-600"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>Importer et exécuter la validation</span>
        </button>
      </form>

      {/* Dataset Catalog & Versions */}
      <div className="earth-card rounded-xl border p-5 space-y-4">
        <h3 className="font-display text-base font-bold text-emerald-950 dark:text-white">
          Jeux de données enregistrés ({datasets.length})
        </h3>
        {datasets.length === 0 ? (
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
            Aucun jeu de données importé via le Centre de Contrôle pour le moment. Les données de référence RGPH-5 sont actives en base.
          </p>
        ) : (
          <div className="space-y-3">
            {datasets.map((ds) => {
              let validation: { valid?: boolean; errors?: string[] } = {};
              try {
                validation = JSON.parse(ds.validation_report || '{}');
              } catch {
                validation = {};
              }
              return (
                <div
                  key={ds.id}
                  className="rounded-xl border border-emerald-900/15 bg-white/75 p-4 dark:border-emerald-500/20 dark:bg-[#061a12]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-display text-sm font-bold text-emerald-950 dark:text-white">
                          {ds.title}
                        </span>
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-emerald-900 dark:bg-emerald-900/60 dark:text-amber-300">
                          {ds.format} · v{ds.current_version}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            ds.status === 'published'
                              ? 'bg-emerald-600 text-white'
                              : ds.status === 'validated'
                                ? 'bg-blue-100 text-blue-800 dark:bg-blue-900/60 dark:text-blue-200'
                                : ds.status === 'archived'
                                  ? 'bg-slate-200 text-slate-700'
                                  : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {ds.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-emerald-800/80 dark:text-emerald-200/80">
                        {ds.description} — Source : {ds.source_name} ({ds.reference_year}) · {ds.row_count} lignes/entités
                      </p>
                      {validation.errors && validation.errors.length > 0 && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-red-700 dark:text-red-300">
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                          <span>{validation.errors.join(' · ')}</span>
                        </p>
                      )}
                      {validation.valid && (
                        <p className="mt-1 flex items-center gap-1 text-[11px] text-emerald-700 dark:text-emerald-400">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                          <span>Structure conforme — prêt pour publication</span>
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => runAction(ds.id, 'validate')}
                        className="rounded-lg border border-emerald-900/20 px-2.5 py-1 text-[11px] font-medium hover:bg-emerald-50 dark:border-emerald-500/30 dark:hover:bg-emerald-900/50"
                      >
                        Revalider
                      </button>
                      {ds.status !== 'published' ? (
                        <button
                          type="button"
                          onClick={() => runAction(ds.id, 'publish')}
                          className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-600"
                        >
                          <Globe className="h-3 w-3" />
                          <span>Publier</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => runAction(ds.id, 'unpublish')}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300"
                        >
                          <EyeOff className="h-3 w-3" />
                          <span>Dépublier</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => runAction(ds.id, 'archive')}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/20 px-2.5 py-1 text-[11px] font-medium dark:border-emerald-500/30"
                      >
                        <Archive className="h-3 w-3" />
                        <span>Archiver</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedId(selectedId === ds.id ? null : ds.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/20 px-2.5 py-1 text-[11px] font-medium dark:border-emerald-500/30"
                      >
                        <RotateCcw className="h-3 w-3" />
                        <span>Versions</span>
                      </button>
                    </div>
                  </div>

                  {selectedId === ds.id && detailQuery.data && (
                    <div className="mt-3 border-t border-emerald-900/10 pt-3 dark:border-emerald-500/20">
                      <div className="text-[11px] font-semibold mb-2">Historique des versions</div>
                      <div className="flex flex-wrap gap-2">
                        {detailQuery.data.versions.map((v) => (
                          <button
                            key={v.id}
                            type="button"
                            onClick={() => runAction(ds.id, 'restore', { version_number: v.version_number })}
                            className="rounded-lg border border-emerald-600/30 bg-emerald-50/70 px-2.5 py-1 text-[11px] hover:bg-emerald-100 dark:bg-emerald-900/40"
                          >
                            Restaurer v{v.version_number} ({v.note})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
