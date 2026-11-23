import { useState, useEffect } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { Plus, X, AlertTriangle, Share2, Check, Download } from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid
} from 'recharts';
import { apiFetch } from '../api';
import type { Territory } from '../types';

interface CompareMatrixRow {
  key: string;
  category: string;
  label: string;
  unit: string;
  values: Record<
    string,
    {
      value_numeric: number | null;
      value_text: string | null;
      year: string;
      is_demo: boolean;
      source_name: string;
      limits: string;
    }
  >;
}

export function ComparePage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialCodes = (searchParams.get('codes') || 'REG-GL,REG-SAV')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 4);

  const [codes, setCodes] = useState<string[]>(initialCodes.length ? initialCodes : ['REG-GL', 'REG-SAV']);
  const [addCode, setAddCode] = useState('');
  const [copied, setCopied] = useState(false);

  const paramCodes = searchParams.get('codes');
  useEffect(() => {
    if (!paramCodes) return;
    const parsed = paramCodes
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    if (parsed.length > 0 && parsed.join(',') !== codes.join(',')) {
      setCodes(parsed);
    }
  }, [paramCodes]);

  useEffect(() => {
    setSearchParams({ codes: codes.join(',') }, { replace: true });
  }, [codes, setSearchParams]);

  const allTerritoriesQuery = useQuery({
    queryKey: ['all-territories-picker'],
    queryFn: () => apiFetch<{ territories: Territory[] }>('/api/territoires/search?limit=100')
  });

  const compareQuery = useQuery({
    queryKey: ['compare', codes.join(',')],
    enabled: codes.length > 0,
    queryFn: () =>
      apiFetch<{ territories: Territory[]; matrix: CompareMatrixRow[]; warnings: string[] }>(
        `/api/territoires/compare?codes=${encodeURIComponent(codes.join(','))}`
      )
  });

  const handleAdd = () => {
    if (!addCode || codes.includes(addCode) || codes.length >= 4) return;
    setCodes((prev) => [...prev, addCode]);
    setAddCode('');
  };

  const handleRemove = (code: string) => {
    if (codes.length <= 1) return;
    setCodes((prev) => prev.filter((c) => c !== code));
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignored
    }
  };

  const availableToAdd = (allTerritoriesQuery.data?.territories || []).filter((t) => !codes.includes(t.code));
  const comparedTerritories = compareQuery.data?.territories || [];
  const chartData = comparedTerritories.map((t) => ({
    name: t.name.replace(' (District Autonome)', ''),
    population: t.population_total,
    electricity: t.electricity_access_pct ?? 0
  }));

  return (
    <div className="mx-auto w-full max-w-[1400px] px-4 py-8 sm:px-6 space-y-6">
      <div className="earth-enter flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-emerald-950 dark:text-white">
            Comparateur territorial
          </h1>
          <p className="mt-1 text-sm text-emerald-900/75 dark:text-emerald-200/75">
            Comparez jusqu’à 4 régions ou préfectures avec contrôle explicite des années de référence, des échelles et des sources.
          </p>
        </div>

        <button
          type="button"
          onClick={handleCopyLink}
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3.5 py-2 text-xs font-medium text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
          <span>{copied ? 'Lien de comparaison copié' : 'Partager la comparaison'}</span>
        </button>
      </div>

      {/* Territory Selector Bar */}
      <div className="earth-card earth-enter-delay-1 rounded-xl border p-4 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          {comparedTerritories.map((terr) => (
            <div
              key={terr.code}
              className="inline-flex items-center gap-2 rounded-lg border border-emerald-900/15 bg-emerald-50/70 px-3 py-1.5 text-xs font-semibold text-emerald-950 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-50"
            >
              <Link to={`/territoire/${terr.code}`} className="hover:underline">
                {terr.name}
              </Link>
              {codes.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemove(terr.code)}
                  aria-label={`Retirer ${terr.name}`}
                  className="text-emerald-700/60 hover:text-red-500 dark:text-emerald-200/60"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
        </div>

        {codes.length < 4 && (
          <div className="flex items-center gap-2">
            <select
              value={addCode}
              onChange={(e) => setAddCode(e.target.value)}
              aria-label="Choisir un territoire à ajouter"
              className="rounded-lg border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-950 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-100"
            >
              <option value="">Ajouter un territoire ({codes.length}/4)…</option>
              {availableToAdd.map((t) => (
                <option key={t.code} value={t.code}>
                  {t.name} ({t.type === 'region' ? 'Région' : t.region_name})
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={handleAdd}
              disabled={!addCode}
              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-50 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Ajouter</span>
            </button>
          </div>
        )}
      </div>

      {/* Methodological Compatibility Warnings */}
      {compareQuery.data?.warnings && compareQuery.data.warnings.length > 0 && (
        <div className="rounded-xl border border-amber-300/60 bg-amber-50 p-4 space-y-1.5 dark:border-amber-500/30 dark:bg-amber-950/40">
          <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>Avertissements de comparabilité méthodologique</span>
          </div>
          {compareQuery.data.warnings.map((w, idx) => (
            <p key={idx} className="text-xs text-amber-800 dark:text-amber-200/90 leading-relaxed">
              • {w}
            </p>
          ))}
        </div>
      )}

      {/* Comparative Chart */}
      {comparedTerritories.length > 0 && (
        <div className="earth-card rounded-xl border p-6 space-y-3">
          <h2 className="font-display text-lg font-bold text-emerald-950 dark:text-white">
            Comparaison démographique RGPH-5 (2022)
          </h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 20, left: 20, bottom: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#34d399" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fill: '#94d3b8', fontSize: 12 }} />
                <YAxis tick={{ fill: '#94d3b8', fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: any) => [`${Number(val).toLocaleString('fr-FR')} hab.`, 'Population 2022']} />
                <Bar dataKey="population" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Side-by-side Indicator Matrix */}
      <div className="earth-card earth-enter-delay-2 overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-emerald-900/15 bg-emerald-50/70 text-xs font-semibold text-emerald-900 dark:border-emerald-500/20 dark:bg-[#071a13]/85 dark:text-amber-300">
            <tr>
              <th className="px-4 py-3 min-w-[220px]">Indicateur & Catégorie</th>
              {comparedTerritories.map((t) => (
                <th key={t.code} className="px-4 py-3 min-w-[180px]">
                  <div className="flex items-center justify-between gap-2">
                    <span>{t.name}</span>
                    <a
                      href={`/api/territoires/${t.code}/export.csv`}
                      title={`Exporter ${t.name} en CSV`}
                      className="text-emerald-700/70 hover:text-emerald-950 dark:text-emerald-200/70 dark:hover:text-amber-300"
                    >
                      <Download className="h-3.5 w-3.5" />
                    </a>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 tabular-nums">
            {(compareQuery.data?.matrix || []).map((row) => (
              <tr key={row.key} className="hover:bg-emerald-50/60 dark:hover:bg-emerald-900/30 align-top">
                <td className="px-4 py-3">
                  <div className="text-[11px] uppercase tracking-wider text-emerald-800/65 dark:text-amber-300/80">{row.category}</div>
                  <div className="font-semibold text-emerald-950 dark:text-white">{row.label}</div>
                </td>
                {comparedTerritories.map((t) => {
                  const cell = row.values[t.code];
                  return (
                    <td key={t.code} className="px-4 py-3 text-xs">
                      {!cell ? (
                        <span className="text-emerald-800/50 dark:text-emerald-200/45">Donnée non disponible</span>
                      ) : (
                        <div className="space-y-1">
                          <div
                            className={`font-semibold ${
                              cell.is_demo
                                ? 'text-amber-700 dark:text-amber-300'
                                : cell.value_numeric === null
                                  ? 'text-emerald-800/60 dark:text-emerald-200/50'
                                  : 'text-emerald-950 dark:text-white'
                            }`}
                          >
                            {cell.value_text || 'Donnée non disponible'}
                          </div>
                          <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/65">
                            Année : {cell.year} · {cell.source_name}
                          </div>
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
