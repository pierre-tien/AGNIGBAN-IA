import { useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowLeft,
  Download,
  Heart,
  Share2,
  GitCompareArrows,
  AlertTriangle,
  ExternalLink,
  Check,
  Loader2,
  FileDown
} from 'lucide-react';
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
import { useI18n } from '../i18n';
import { useAuth } from '../authContext';
import { AudioControls } from '../components/AudioControls';
import { TerritoryRadarChart } from '../components/TerritoryRadarChart';
import { TerritoryPopulationBarChart } from '../components/TerritoryPopulationBarChart';
import type { Territory, Indicator, Place } from '../types';

const CATEGORY_LABELS: Record<string, string> = {
  population: 'Population',
  education: 'Éducation',
  sante: 'Santé',
  agriculture: 'Agriculture',
  energie: 'Énergie',
  risques: 'Risques & Inondations',
  infrastructures: 'Infrastructures'
};

export function TerritoryDetail() {
  const { code } = useParams<{ code: string }>();
  const navigate = useNavigate();
  const { t, lang } = useI18n();
  const { isFavorite, toggleFavorite } = useAuth();
  const [copied, setCopied] = useState(false);
  const [favMsg, setFavMsg] = useState<string | null>(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [activeCat, setActiveCat] = useState<string>('all');

  const query = useQuery({
    queryKey: ['territory-detail', code],
    enabled: Boolean(code),
    queryFn: () =>
      apiFetch<{ territory: Territory; indicators: Indicator[]; places: Place[]; children: Territory[] }>(
        `/api/territoires/${encodeURIComponent(code!)}`
      )
  });

  if (query.isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 text-sm text-slate-500">{t('loading')}</div>
    );
  }

  if (query.isError || !query.data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12 space-y-3">
        <p className="text-sm text-red-700 dark:text-red-400">Territoire introuvable ou erreur serveur.</p>
        <Link to="/territoires" className="text-sm font-medium text-emerald-700 hover:underline">
          Retour au répertoire
        </Link>
      </div>
    );
  }

  const { territory, indicators, places, children } = query.data;

  const filteredIndicators =
    activeCat === 'all' ? indicators : indicators.filter((ind) => ind.category === activeCat);

  const chartData =
    children.length > 0
      ? children.map((c) => ({ name: c.name, population: c.population_total }))
      : [
          {
            name: territory.name,
            population: territory.population_total
          }
        ];

  const speechText =
    lang === 'en'
      ? `${territory.name}, ${territory.type === 'region' ? 'Region' : 'Prefecture'} in Togo, parent region ${territory.region_name}, administrative seat ${territory.chef_lieu}. Official 2022 census population: ${territory.population_total} inhabitants. ${territory.electricity_scope}.`
      : `${territory.name}, ${territory.type === 'region' ? 'Région' : 'Préfecture'} rattachée à ${territory.region_name}, chef-lieu ${territory.chef_lieu}. Population officielle RGPH-5 2022 : ${territory.population_total.toLocaleString('fr-FR')} habitants. ${territory.electricity_scope}.`;

  const handleCopyShare = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const handleFav = async () => {
    setFavMsg(null);
    try {
      await toggleFavorite(territory.code);
    } catch (err) {
      setFavMsg(err instanceof Error ? err.message : 'Connexion requise.');
    }
  };

  const handleExportPdf = async () => {
    if (downloadingPdf) return;
    setDownloadingPdf(true);
    setPdfError(null);
    try {
      const response = await fetch(`/api/territoires/${encodeURIComponent(territory.code)}/export.pdf`);
      if (!response.ok) {
        throw new Error('Impossible de générer le document PDF.');
      }
      const blob = await response.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `agnigban-${territory.code.toLowerCase()}.pdf`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    } catch (err) {
      setPdfError(err instanceof Error ? err.message : 'Erreur lors du téléchargement du PDF.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  return (
    <div className="mx-auto w-full max-w-[1300px] px-4 py-8 sm:px-6 space-y-8">
      {/* Top breadcrumb & actions */}
      <div className="earth-enter flex flex-wrap items-center justify-between gap-4">
        <Link
          to="/territoires"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-800/80 hover:text-emerald-950 dark:text-emerald-200/80 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>Tous les territoires</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <AudioControls text={speechText} />

          <button
            type="button"
            onClick={handleFav}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
              isFavorite(territory.code)
                ? 'border-emerald-700 bg-emerald-50 text-emerald-900 dark:border-amber-400/50 dark:bg-emerald-900/60 dark:text-amber-300'
                : 'border-emerald-900/15 bg-white text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50'
            }`}
          >
            <Heart className="h-3.5 w-3.5" />
            <span>{isFavorite(territory.code) ? t('removeFavorite') : t('addFavorite')}</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(`/comparateur?codes=${territory.code}`)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
          >
            <GitCompareArrows className="h-3.5 w-3.5" />
            <span>{t('compareAdd')}</span>
          </button>

          <button
            type="button"
            onClick={handleCopyShare}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> : <Share2 className="h-3.5 w-3.5" />}
            <span>{copied ? 'Lien copié' : t('shareLink')}</span>
          </button>

          <a
            href={`/api/territoires/${territory.code}/export.csv`}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3 py-1.5 text-xs font-medium text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{t('exportCsv')}</span>
          </a>

          <button
            type="button"
            onClick={handleExportPdf}
            disabled={downloadingPdf}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 disabled:opacity-60 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
          >
            {downloadingPdf ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FileDown className="h-3.5 w-3.5" />
            )}
            <span>{downloadingPdf ? 'Exportation…' : t('exportPdf')}</span>
          </button>
        </div>
      </div>

      {favMsg && (
        <div className="rounded-lg border border-amber-300/60 bg-amber-50 px-4 py-2.5 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-950/60 dark:text-amber-300">
          {favMsg}
        </div>
      )}

      {pdfError && (
        <div className="rounded-lg border border-red-300/60 bg-red-50 px-4 py-2.5 text-xs text-red-900 dark:border-red-500/30 dark:bg-red-950/60 dark:text-red-300">
          {pdfError}
        </div>
      )}

      {/* Territory Header Summary */}
      <section className="earth-card earth-enter-delay-1 rounded-xl border p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <div className="text-xs text-emerald-800/75 dark:text-amber-300/90">
              {territory.type === 'region' ? 'Région / District' : 'Préfecture'} · Rattachement : {territory.region_name} · Code :{' '}
              <span className="font-mono">{territory.code}</span>
            </div>
            <h1 className="font-display text-3xl font-bold text-emerald-950 dark:text-white mt-1">
              {territory.name}
            </h1>
          </div>
          <div className="font-mono text-xs text-emerald-800/70 dark:text-emerald-200/70 tabular-nums">
            {territory.lat.toFixed(4)}° N, {territory.lng.toFixed(4)}° E
          </div>
        </div>

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 border-t border-emerald-900/10 pt-5 dark:border-emerald-500/20 tabular-nums">
          <div>
            <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">Population RGPH-5 ({territory.data_year})</div>
            <div className="mt-1 text-2xl font-bold text-emerald-950 dark:text-white">
              {territory.population_total.toLocaleString('fr-FR')}
            </div>
            <div className="text-xs text-emerald-800/65 dark:text-emerald-200/60 mt-0.5">INSEED Togo</div>
          </div>

          <div>
            <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">Chef-lieu</div>
            <div className="mt-1 text-2xl font-bold text-emerald-950 dark:text-white">{territory.chef_lieu}</div>
            <div className="text-xs text-emerald-800/65 dark:text-emerald-200/60 mt-0.5">Centre administratif</div>
          </div>

          <div>
            <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">Accès à l’électricité</div>
            <div className="mt-1 text-2xl font-bold text-emerald-950 dark:text-white">
              {territory.electricity_access_pct !== null ? `~${territory.electricity_access_pct}%` : 'Non désagrégé'}
            </div>
            <div className="text-xs text-emerald-800/65 dark:text-emerald-200/60 mt-0.5">{territory.electricity_scope}</div>
          </div>

          <div>
            <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70">Infrastructures géolocalisées</div>
            <div className="mt-1 text-2xl font-bold text-emerald-950 dark:text-white">{places.length}</div>
            <div className="text-xs text-emerald-800/65 dark:text-emerald-200/60 mt-0.5">Socle documenté local</div>
          </div>
        </div>

        <div className="mt-5 rounded-lg border border-emerald-900/15 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 dark:border-emerald-500/20 dark:bg-[#071a13]/85 dark:text-emerald-100/85 flex items-start gap-2.5">
          <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold">Limites méthodologiques du territoire : </span>
            {territory.data_limits}
          </div>
        </div>
      </section>

      {/* Population Comparison Bar Chart (Current vs Previous Years) */}
      <div className="earth-enter-delay-2">
        <TerritoryPopulationBarChart territory={territory} indicators={indicators} />
      </div>

      {/* Thematic Radar Chart */}
      <div className="earth-enter-delay-2">
        <TerritoryRadarChart territory={territory} indicators={indicators} />
      </div>

      {/* Indicators Section */}
      <section className="earth-enter-delay-2 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
            Indicateurs disponibles, sources et années
          </h2>

          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => setActiveCat('all')}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                activeCat === 'all'
                  ? 'bg-emerald-800 text-white dark:bg-emerald-500 dark:text-[#071a13]'
                  : 'bg-emerald-100/80 text-emerald-900 dark:bg-[#0d281e] dark:text-emerald-200/80'
              }`}
            >
              Toutes ({indicators.length})
            </button>
            {Object.entries(CATEGORY_LABELS).map(([key, label]) => {
              const count = indicators.filter((i) => i.category === key).length;
              if (count === 0) return null;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveCat(key)}
                  className={`rounded-md px-3 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 ${
                    activeCat === key
                      ? 'bg-emerald-800 text-white dark:bg-emerald-500 dark:text-[#071a13]'
                      : 'bg-emerald-100/80 text-emerald-900 dark:bg-[#0d281e] dark:text-emerald-200/80'
                  }`}
                >
                  {label} ({count})
                </button>
              );
            })}
          </div>
        </div>

        <div className="earth-card overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-emerald-900/15 bg-emerald-50/70 text-xs font-semibold text-emerald-900 dark:border-emerald-500/20 dark:bg-[#071a13]/85 dark:text-amber-300">
              <tr>
                <th className="px-4 py-3">Catégorie</th>
                <th className="px-4 py-3">Indicateur</th>
                <th className="px-4 py-3">Valeur</th>
                <th className="px-4 py-3">Année</th>
                <th className="px-4 py-3">Source & Limites</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 tabular-nums">
              {filteredIndicators.map((ind) => (
                <tr key={ind.id} className="hover:bg-emerald-50/60 dark:hover:bg-emerald-900/30">
                  <td className="px-4 py-3 text-xs font-medium text-emerald-800/75 dark:text-emerald-200/75">
                    {CATEGORY_LABELS[ind.category] || ind.category}
                  </td>
                  <td className="px-4 py-3 font-medium text-emerald-950 dark:text-white">{ind.label}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-semibold ${
                        ind.is_demo
                          ? 'text-amber-700 dark:text-amber-300'
                          : ind.value_numeric === null
                            ? 'text-emerald-800/60 dark:text-emerald-200/50'
                            : 'text-emerald-950 dark:text-white'
                      }`}
                    >
                      {ind.value_text || t('noData')}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono text-xs text-emerald-800/75 dark:text-emerald-200/75">{ind.year}</td>
                  <td className="px-4 py-3 text-xs text-emerald-800/80 dark:text-emerald-200/80 max-w-md">
                    <a
                      href={ind.source_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-amber-300"
                    >
                      <span>{ind.source_name}</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    <div className="mt-0.5 text-[11px] text-emerald-800/65 dark:text-emerald-200/60">{ind.limits}</div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Chart: Prefectures population distribution (when region) */}
      {children.length > 0 && (
        <section className="earth-card recharts-fade-in rounded-xl border p-6 space-y-4">
          <div>
            <h2 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
              Répartition démographique par préfecture (RGPH-5 2022)
            </h2>
            <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">
              Source : INSEED Togo — Résultats définitifs RGPH-5 (novembre 2022).
            </p>
          </div>
          <div className="recharts-fade-in-delay h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 20, left: 20, bottom: 25 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#34d399" strokeOpacity={0.2} />
                <XAxis dataKey="name" tick={{ fill: '#94d3b8', fontSize: 11 }} interval={0} angle={-18} textAnchor="end" />
                <YAxis tick={{ fill: '#94d3b8', fontSize: 11 }} tickFormatter={(v) => `${Math.round(v / 1000)}k`} />
                <Tooltip formatter={(val: any) => [`${Number(val).toLocaleString('fr-FR')} hab.`, 'Population (2022)']} />
                <Bar
                  dataKey="population"
                  fill="#10b981"
                  radius={[4, 4, 0, 0]}
                  isAnimationActive={true}
                  animationBegin={100}
                  animationDuration={750}
                  animationEasing="ease-out"
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* Places & Infrastructures */}
      <section className="space-y-3">
        <h2 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
          Infrastructures et localités recensées ({places.length})
        </h2>
        <div className="earth-card overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-emerald-900/15 bg-emerald-50/70 text-xs font-semibold text-emerald-900 dark:border-emerald-500/20 dark:bg-[#071a13]/85 dark:text-amber-300">
              <tr>
                <th className="px-4 py-3">Nom</th>
                <th className="px-4 py-3">Catégorie</th>
                <th className="px-4 py-3">Coordonnées</th>
                <th className="px-4 py-3">Statut opérationnel</th>
                <th className="px-4 py-3">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 tabular-nums">
              {places.map((p) => (
                <tr key={p.id} className="hover:bg-emerald-50/60 dark:hover:bg-emerald-900/30">
                  <td className="px-4 py-2.5 font-medium text-emerald-950 dark:text-white">{p.name}</td>
                  <td className="px-4 py-2.5 text-xs text-emerald-900/80 dark:text-emerald-200/80">{p.subcategory}</td>
                  <td className="px-4 py-2.5 font-mono text-xs text-emerald-800/75 dark:text-emerald-200/75">
                    {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                  </td>
                  <td className="px-4 py-2.5 text-xs text-emerald-900/80 dark:text-emerald-200/80">{p.operational_status}</td>
                  <td className="px-4 py-2.5 text-xs text-emerald-800/70 dark:text-emerald-200/70">{p.source_name || p.status_source}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
