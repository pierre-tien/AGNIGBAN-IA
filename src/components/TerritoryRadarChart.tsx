import {
  ResponsiveContainer,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  Radar,
  Tooltip
} from 'recharts';
import type { Territory, Indicator } from '../types';

interface TerritoryRadarChartProps {
  territory: Territory;
  indicators: Indicator[];
}

interface RadarAxisDatum {
  theme: string;
  score: number;
  rawLabel: string;
  status: 'official' | 'partial' | 'demo' | 'missing';
  note: string;
}

export function TerritoryRadarChart({ territory, indicators }: TerritoryRadarChartProps) {
  const byKey = new Map(indicators.map((ind) => [ind.key, ind]));

  const maxPopBenchmark = territory.type === 'region' ? 2_188_376 : 1_305_681;
  const popScore = Math.min(100, Math.max(4, Math.round((territory.population_total / maxPopBenchmark) * 100)));

  const elecInd = byKey.get('acces_electricite');
  const elecScore =
    elecInd?.value_numeric !== null && elecInd?.value_numeric !== undefined ? Math.round(elecInd.value_numeric) : 0;

  const eduInd = byKey.get('etablissements_repertories');
  const eduCount = eduInd?.value_numeric ?? 0;
  const eduBenchmark = territory.type === 'region' ? 120 : 25;
  const eduScore = eduCount > 0 ? Math.min(100, Math.max(8, Math.round((eduCount / eduBenchmark) * 100))) : 0;

  const santeInd = byKey.get('formations_sanitaires_repertoriees');
  const santeCount = santeInd?.value_numeric ?? 0;
  const santeBenchmark = territory.type === 'region' ? 200 : 45;
  const santeScore = santeCount > 0 ? Math.min(100, Math.max(8, Math.round((santeCount / santeBenchmark) * 100))) : 0;

  const agriInd = byKey.get('marches_agricoles_repertories');
  const agriCount = agriInd?.value_numeric ?? 0;
  const agriBenchmark = territory.type === 'region' ? 150 : 30;
  const agriScore = agriCount > 0 ? Math.min(100, Math.max(8, Math.round((agriCount / agriBenchmark) * 100))) : 0;

  const friInd = byKey.get('indice_fri');
  const friNumeric = friInd?.is_demo ? friInd.value_numeric : null;
  const hasFriDemo = friNumeric !== null && friNumeric !== undefined;
  const resilienceScore = hasFriDemo ? Math.round((1 - friNumeric) * 100) : 0;

  const data: RadarAxisDatum[] = [
    {
      theme: 'Démographie',
      score: popScore,
      rawLabel: `${territory.population_total.toLocaleString('fr-FR')} hab.`,
      status: 'official',
      note: 'Indice relatif RGPH-5 (2022) par rapport au territoire le plus peuplé de même niveau'
    },
    {
      theme: 'Énergie',
      score: elecScore,
      rawLabel:
        elecInd?.value_numeric !== null && elecInd?.value_numeric !== undefined
          ? `~${elecInd.value_numeric}%`
          : 'Donnée non disponible',
      status: elecInd?.value_numeric !== null && elecInd?.value_numeric !== undefined ? 'official' : 'missing',
      note: elecInd?.limits || 'Taux préfectoral non désagrégé'
    },
    {
      theme: 'Éducation',
      score: eduScore,
      rawLabel: eduCount > 0 ? `${eduCount.toLocaleString('fr-FR')} lycée(s)/sup.` : 'Donnée non disponible',
      status: eduCount > 0 ? 'official' : 'missing',
      note: 'Lycées & établissements supérieurs (MEPSTA / MESR via opendata.gouv.tg)'
    },
    {
      theme: 'Santé',
      score: santeScore,
      rawLabel: santeCount > 0 ? `${santeCount.toLocaleString('fr-FR')} structure(s)` : 'Donnée non disponible',
      status: santeCount > 0 ? 'official' : 'missing',
      note: 'Formations sanitaires publiques et privées (MSHPAUS via opendata.gouv.tg)'
    },
    {
      theme: 'Agriculture',
      score: agriScore,
      rawLabel: agriCount > 0 ? `${agriCount.toLocaleString('fr-FR')} marché(s)` : 'Donnée non disponible',
      status: agriCount > 0 ? 'official' : 'missing',
      note: 'Marchés locaux et agricoles géolocalisés (MCICL / MAEDR via opendata.gouv.tg)'
    },
    {
      theme: 'Résilience (Démo)',
      score: resilienceScore,
      rawLabel: hasFriDemo
        ? `${resilienceScore}/100 (DÉMONSTRATION — valeur fictive)`
        : 'Donnée non disponible',
      status: hasFriDemo ? 'demo' : 'missing',
      note: hasFriDemo
        ? 'DÉMONSTRATION — valeur fictive dérivée de 1 - FRI (à remplacer par AdapTogo)'
        : 'Indice FRI non importé localement'
    }
  ];

  const availableAxes = data.filter((d) => d.status !== 'missing');
  const strongest = [...availableAxes].sort((a, b) => b.score - a.score)[0];
  const weakest = [...availableAxes].sort((a, b) => a.score - b.score)[0];

  return (
    <section className="earth-card recharts-fade-in rounded-xl border p-6 space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
            Profil thématique radar — Points forts et vulnérabilités
          </h2>
          <p className="mt-1 text-xs text-emerald-900/75 dark:text-emerald-200/75 max-w-2xl">
            Visualisation normalisée (0 à 100) des thématiques documentées. Un axe à 0 signale une donnée absente ou non encore désagrégée à cette échelle ; l’axe Résilience utilise les valeurs marquées « DÉMONSTRATION — valeur fictive » lorsqu’elles sont présentes.
          </p>
        </div>

        {strongest && weakest && availableAxes.length >= 2 && (
          <div className="flex flex-wrap gap-4 text-xs tabular-nums">
            <div>
              <span className="text-emerald-800/70 dark:text-emerald-200/70">Point fort observé : </span>
              <strong className="text-emerald-700 dark:text-emerald-300">
                {strongest.theme} ({strongest.score}/100)
              </strong>
            </div>
            <div>
              <span className="text-emerald-800/70 dark:text-emerald-200/70">Point de vigilance : </span>
              <strong className="text-amber-700 dark:text-amber-300">
                {weakest.theme} ({weakest.score}/100)
              </strong>
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="recharts-fade-in-delay lg:col-span-6 h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <RadarChart cx="50%" cy="50%" outerRadius="74%" data={data}>
              <PolarGrid stroke="#34d399" strokeOpacity={0.28} />
              <PolarAngleAxis
                dataKey="theme"
                tick={{ fill: '#94d3b8', fontSize: 11, fontWeight: 500 }}
              />
              <PolarRadiusAxis
                angle={30}
                domain={[0, 100]}
                tick={{ fill: '#94d3b8', fontSize: 10 }}
                tickCount={5}
              />
              <Radar
                name={territory.name}
                dataKey="score"
                stroke="#f59e0b"
                strokeWidth={2.2}
                fill="#10b981"
                fillOpacity={0.34}
                isAnimationActive={true}
                animationBegin={100}
                animationDuration={750}
                animationEasing="ease-out"
              />
              <Tooltip
                formatter={(_value: unknown, _name: unknown, item: { payload?: RadarAxisDatum }) => {
                  const p = item?.payload;
                  if (!p) return ['', ''];
                  return [`${p.score}/100 · ${p.rawLabel}`, p.theme];
                }}
              />
            </RadarChart>
          </ResponsiveContainer>
        </div>

        <div className="lg:col-span-6 divide-y divide-emerald-900/10 dark:divide-emerald-500/15 border-t lg:border-t-0 lg:border-l border-emerald-900/10 dark:border-emerald-500/15 lg:pl-6">
          {data.map((axis) => (
            <div key={axis.theme} className="py-2.5 flex items-start justify-between gap-4 tabular-nums">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-emerald-950 dark:text-white">{axis.theme}</div>
                <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">{axis.note}</div>
              </div>
              <div className="text-right shrink-0">
                <div
                  className={`text-xs font-mono font-semibold ${
                    axis.status === 'demo'
                      ? 'text-amber-700 dark:text-amber-300'
                      : axis.status === 'missing'
                        ? 'text-emerald-800/50 dark:text-emerald-200/45'
                        : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  {axis.status === 'missing' ? 'N/D' : `${axis.score}/100`}
                </div>
                <div className="text-[11px] text-emerald-900/80 dark:text-emerald-100/80 max-w-[180px] truncate">
                  {axis.rawLabel}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
