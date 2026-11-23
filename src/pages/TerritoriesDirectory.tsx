import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Search, GitCompareArrows, ArrowUpRight, AlertCircle } from 'lucide-react';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import type { Territory } from '../types';

export function TerritoriesDirectory() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'region' | 'prefecture'>('all');
  const [regionFilter, setRegionFilter] = useState('');
  const [selectedForCompare, setSelectedForCompare] = useState<string[]>([]);

  const query = useQuery({
    queryKey: ['directory', q, typeFilter, regionFilter],
    queryFn: () => {
      const params = new URLSearchParams({ limit: '100' });
      if (q.trim()) params.set('q', q.trim());
      if (typeFilter !== 'all') params.set('type', typeFilter);
      if (regionFilter) params.set('region', regionFilter);
      return apiFetch<{ territories: Territory[] }>(`/api/territoires/search?${params.toString()}`);
    }
  });

  const toggleCompare = (code: string) => {
    setSelectedForCompare((prev) => {
      if (prev.includes(code)) return prev.filter((c) => c !== code);
      if (prev.length >= 4) return prev;
      return [...prev, code];
    });
  };

  const rows = query.data?.territories || [];

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-8 sm:px-6 space-y-6">
      <div className="earth-enter flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-emerald-950 dark:text-white">
            Répertoire des territoires du Togo
          </h1>
          <p className="mt-1 text-sm text-emerald-900/75 dark:text-emerald-200/75">
            5 régions administratives, District Autonome du Grand Lomé et 39 préfectures · Source démographique officielle INSEED RGPH-5 (2022).
          </p>
        </div>

        {selectedForCompare.length > 0 && (
          <button
            type="button"
            onClick={() => navigate(`/comparateur?codes=${selectedForCompare.join(',')}`)}
            className="inline-flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            <GitCompareArrows className="h-4 w-4" />
            <span>Comparer ({selectedForCompare.length}/4)</span>
          </button>
        )}
      </div>

      {/* Filters bar */}
      <div className="earth-card earth-enter-delay-1 flex flex-wrap items-center gap-3 rounded-xl border p-4">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-700/60 dark:text-emerald-400/70" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filtrer par nom, chef-lieu ou code…"
            className="w-full rounded-lg border border-emerald-900/15 bg-emerald-50/50 py-2 pl-9 pr-3 text-sm focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-50 dark:focus:border-amber-400"
          />
        </div>

        <div className="inline-flex items-center gap-1 rounded-lg bg-emerald-100/70 p-1 dark:bg-[#071a13] border border-transparent dark:border-emerald-500/20">
          {(['all', 'region', 'prefecture'] as const).map((tp) => (
            <button
              key={tp}
              type="button"
              onClick={() => setTypeFilter(tp)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                typeFilter === tp
                  ? 'bg-white text-emerald-950 shadow-sm dark:bg-emerald-700 dark:text-white'
                  : 'text-emerald-800/75 dark:text-emerald-200/75'
              }`}
            >
              {tp === 'all' ? 'Tous' : tp === 'region' ? 'Régions & Grand Lomé' : 'Préfectures (39)'}
            </button>
          ))}
        </div>

        <select
          value={regionFilter}
          onChange={(e) => setRegionFilter(e.target.value)}
          aria-label="Filtrer par région de rattachement"
          className="rounded-lg border border-emerald-900/15 bg-white px-3 py-2 text-xs font-medium text-emerald-950 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-100"
        >
          <option value="">Toutes les régions</option>
          <option value="REG-GL">Grand Lomé</option>
          <option value="REG-MAR">Maritime</option>
          <option value="REG-PLA">Plateaux</option>
          <option value="REG-CEN">Centrale</option>
          <option value="REG-KAR">Kara</option>
          <option value="REG-SAV">Savanes</option>
        </select>
      </div>

      {/* Data table */}
      <div className="earth-card earth-enter-delay-2 overflow-x-auto rounded-xl border">
        {query.isError ? (
          <div className="p-6 text-sm text-red-700 dark:text-red-400 flex items-center gap-2">
            <AlertCircle className="h-4 w-4" />
            <span>Erreur de chargement.</span>
            <button type="button" onClick={() => query.refetch()} className="underline font-medium">
              {t('retry')}
            </button>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-emerald-900/15 bg-emerald-50/70 text-xs font-semibold text-emerald-900 dark:border-emerald-500/20 dark:bg-[#071a13]/85 dark:text-amber-300">
              <tr>
                <th className="px-4 py-3 w-12">Comp.</th>
                <th className="px-4 py-3">Territoire</th>
                <th className="px-4 py-3">Type</th>
                <th className="px-4 py-3">Rattachement</th>
                <th className="px-4 py-3">Chef-lieu</th>
                <th className="px-4 py-3 text-right">Population (2022)</th>
                <th className="px-4 py-3 text-right">Électricité</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 tabular-nums">
              {query.isLoading && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-emerald-800/70 dark:text-emerald-200/70">
                    {t('loading')}
                  </td>
                </tr>
              )}
              {!query.isLoading && rows.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-emerald-800/70 dark:text-emerald-200/70">
                    Aucun territoire ne correspond à cette recherche.
                  </td>
                </tr>
              )}
              {rows.map((terr) => {
                const checked = selectedForCompare.includes(terr.code);
                return (
                  <tr key={terr.code} className="hover:bg-emerald-50/60 dark:hover:bg-emerald-900/30 h-11">
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={!checked && selectedForCompare.length >= 4}
                        onChange={() => toggleCompare(terr.code)}
                        aria-label={`Sélectionner ${terr.name} pour comparer`}
                        className="h-4 w-4 rounded border-emerald-400 text-emerald-700 focus:ring-emerald-600"
                      />
                    </td>
                    <td className="px-4 py-2 font-semibold text-emerald-950 dark:text-white">
                      <Link to={`/territoire/${terr.code}`} className="hover:text-emerald-700 dark:hover:text-amber-300">
                        {terr.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2 text-xs text-emerald-800/75 dark:text-emerald-200/70">
                      {terr.type === 'region' ? 'Région / District' : 'Préfecture'}
                    </td>
                    <td className="px-4 py-2 text-emerald-900/80 dark:text-emerald-100/85">{terr.region_name}</td>
                    <td className="px-4 py-2 text-emerald-900/80 dark:text-emerald-100/85">{terr.chef_lieu}</td>
                    <td className="px-4 py-2 text-right font-mono font-medium text-emerald-950 dark:text-white">
                      {terr.population_total.toLocaleString('fr-FR')}
                    </td>
                    <td className="px-4 py-2 text-right font-mono text-xs text-emerald-800/80 dark:text-emerald-200/80">
                      {terr.electricity_access_pct !== null ? `~${terr.electricity_access_pct}%` : 'Non désagrégé'}
                    </td>
                    <td className="px-4 py-2 text-right">
                      <Link
                        to={`/territoire/${terr.code}`}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline dark:text-amber-300"
                      >
                        <span>Fiche</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
