import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell
} from 'recharts';
import { Info } from 'lucide-react';
import type { Territory, Indicator } from '../types';

interface TerritoryPopulationBarChartProps {
  territory: Territory;
  indicators: Indicator[];
}

export interface PopulationYearDatum {
  year: string;
  yearNum: number;
  yearLabel: string;
  population: number;
  isCurrent: boolean;
  source: string;
  deltaPct: number | null;
}

function extractYear(rawYear: string): string | null {
  const m = String(rawYear || '').match(/\b(19\d{2}|20\d{2})\b/);
  return m ? m[1] : null;
}

export function buildPopulationSeries(
  territory: Territory,
  indicators: Indicator[]
): PopulationYearDatum[] {
  const currentYear = extractYear(territory.data_year) || territory.data_year || '2022';
  const byYear = new Map<string, { population: number; source: string; isCurrent: boolean }>();

  byYear.set(currentYear, {
    population: territory.population_total,
    source: 'INSEED Togo (RGPH-5)',
    isCurrent: true
  });

  for (const ind of indicators) {
    if (ind.is_demo || ind.value_numeric === null || ind.value_numeric <= 0) continue;
    if (ind.category !== 'population') continue;

    const k = ind.key.toLowerCase();
    const u = (ind.unit || '').toLowerCase();
    const isTotalPopulationKey =
      k === 'population_totale' ||
      k === 'population_historique' ||
      k.startsWith('population_annee') ||
      (k.includes('population') && !k.includes('densite') && !k.includes('sexe') && u.includes('hab'));

    if (!isTotalPopulationKey) continue;

    const yr = extractYear(ind.year);
    if (!yr) continue;

    const existing = byYear.get(yr);
    if (!existing || (!existing.isCurrent && yr !== currentYear)) {
      byYear.set(yr, {
        population: Math.round(ind.value_numeric),
        source: ind.source_name || 'Source documentée',
        isCurrent: yr === currentYear
      });
    }
  }

  const sorted = Array.from(byYear.entries())
    .map(([year, val]) => ({
      year,
      yearNum: Number(year) || 0,
      yearLabel: val.isCurrent ? `${year} (actuelle)` : year,
      population: val.population,
      isCurrent: val.isCurrent,
      source: val.source
    }))
    .sort((a, b) => a.yearNum - b.yearNum);

  return sorted.map((item, idx) => {
    const prev = idx > 0 ? sorted[idx - 1] : null;
    const deltaPct =
      prev && prev.population > 0
        ? Math.round(((item.population - prev.population) / prev.population) * 1000) / 10
        : null;
    return { ...item, deltaPct };
  });
}

function formatAxisPopulation(v: number): string {
  if (v >= 1_000_000) {
    const m = v / 1_000_000;
    return `${m % 1 === 0 ? m.toFixed(0) : m.toFixed(1)}M`;
  }
  if (v >= 1000) {
    return `${Math.round(v / 1000)}k`;
  }
  return String(v);
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: PopulationYearDatum }>;
}

function PopulationTooltip({ active, payload }: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0].payload;
  return (
    <div className="rounded-lg border border-emerald-500/30 bg-[#071f16]/95 px-3.5 py-2.5 text-xs text-emerald-50 shadow-xl backdrop-blur-md tabular-nums">
      <div className="font-semibold text-amber-300">{d.yearLabel}</div>
      <div className="mt-1 text-sm font-bold text-white">
        {d.population.toLocaleString('fr-FR')} hab.
      </div>
      {d.deltaPct !== null && (
        <div className="mt-0.5 text-[11px] text-emerald-300">
          Variation : {d.deltaPct >= 0 ? '+' : ''}
          {d.deltaPct.toFixed(1)} % vs année précédente
        </div>
      )}
      <div className="mt-1 text-[10px] text-emerald-200/75">{d.source}</div>
    </div>
  );
}

export function TerritoryPopulationBarChart({
  territory,
  indicators
}: TerritoryPopulationBarChartProps) {
  const series = buildPopulationSeries(territory, indicators);
  const hasPreviousYears = series.length > 1;
  const earliest = series[0];
  const latest = series[series.length - 1];
  const overallGrowthPct =
    hasPreviousYears && earliest.population > 0
      ? Math.round(((latest.population - earliest.population) / earliest.population) * 1000) / 10
      : null;

  return (
    <section className="earth-card recharts-fade-in rounded-xl border p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
            Population actuelle et comparaison historique
          </h2>
          <p className="mt-1 text-xs text-emerald-900/75 dark:text-emerald-200/75 max-w-2xl">
            Comparaison de la population officielle actuelle de {territory.name} ({territory.data_year}) avec les années précédentes disponibles dans les sources documentées.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-emerald-900/80 dark:text-emerald-200/80 tabular-nums">
          <span>
            Actuelle ({latest.year}) :{' '}
            <strong className="text-emerald-700 dark:text-emerald-300">
              {latest.population.toLocaleString('fr-FR')} hab.
            </strong>
          </span>
          {overallGrowthPct !== null && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                Évolution depuis {earliest.year} :{' '}
                <strong className="text-amber-700 dark:text-amber-300">
                  {overallGrowthPct >= 0 ? '+' : ''}
                  {overallGrowthPct.toFixed(1)} %
                </strong>
              </span>
            </>
          )}
        </div>
      </div>

      <div className="recharts-fade-in-delay h-72 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={series} margin={{ top: 12, right: 20, left: 16, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#34d399" strokeOpacity={0.2} vertical={false} />
            <XAxis
              dataKey="yearLabel"
              tick={{ fill: '#94a3b8', fontSize: 12, fontWeight: 500 }}
              axisLine={{ stroke: '#34d399', strokeOpacity: 0.25 }}
              tickLine={false}
            />
            <YAxis
              tick={{ fill: '#94a3b8', fontSize: 11 }}
              tickFormatter={formatAxisPopulation}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip content={<PopulationTooltip />} cursor={{ fill: 'rgba(16, 185, 129, 0.08)' }} />
            <Bar
              dataKey="population"
              radius={[6, 6, 0, 0]}
              maxBarSize={84}
              isAnimationActive={true}
              animationBegin={100}
              animationDuration={750}
              animationEasing="ease-out"
            >
              {series.map((entry) => (
                <Cell
                  key={entry.year}
                  fill={entry.isCurrent ? '#10b981' : '#f59e0b'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-emerald-900/10 pt-3 text-xs text-emerald-900/75 dark:border-emerald-500/15 dark:text-emerald-200/75 tabular-nums">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#10b981]" aria-hidden="true" />
            <span>Population actuelle ({latest.year})</span>
          </span>
          {hasPreviousYears && (
            <span className="inline-flex items-center gap-1.5">
              <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#f59e0b]" aria-hidden="true" />
              <span>Années précédentes documentées</span>
            </span>
          )}
        </div>

        {!hasPreviousYears ? (
          <div className="inline-flex items-start gap-1.5 text-[11px] text-emerald-900/75 dark:text-emerald-200/75">
            <Info className="h-3.5 w-3.5 text-amber-500 shrink-0 mt-0.5" />
            <span>
              Aucune série historique antérieure (ex. RGPH-4 2010) n’est encore importée localement pour {territory.name} : seule l’année officielle {latest.year} est affichée sans extrapolation.
            </span>
          </div>
        ) : (
          <div className="text-[11px] text-emerald-900/70 dark:text-emerald-200/70">
            {series.length} années comparées · {series.map((s) => `${s.year} (${s.population.toLocaleString('fr-FR')})`).join(' · ')}
          </div>
        )}
      </div>
    </section>
  );
}
