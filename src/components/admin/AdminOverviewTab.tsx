import {
  Database as DbIcon,
  Users,
  MapPin,
  Mic,
  Bot,
  Layers,
  AlertTriangle,
  CheckCircle2,
  Activity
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
import type { AuditLogEntry } from '../../types';

export interface DashboardPayload {
  counts: {
    users: number;
    activeUsers: number;
    admins: number;
    territories: number;
    indicators: number;
    places: number;
    sources: number;
    datasetsPublished: number;
    datasetsTotal: number;
    activeLayers: number;
    publishedAnnouncements: number;
    voiceCalls: number;
    voiceErrors: number;
    aiCalls: number;
    aiErrors: number;
  };
  services: {
    sqlite: string;
    voiceAssistant: string;
    aiAssistant: string;
    googleMapsConfigured: boolean;
  };
  alerts: Array<{ severity: 'info' | 'warning'; message: string }>;
  placesByCategory: Array<{ category: string; count: number }>;
  territoriesByRegion: Array<{ region_name: string; count: number; pop: number }>;
  recentAudit: AuditLogEntry[];
}

export function AdminOverviewTab({ data }: { data: DashboardPayload }) {
  const kpis = [
    { label: 'Territoires documentés', value: data.counts.territories, sub: `${data.counts.indicators} indicateurs`, icon: DbIcon },
    { label: 'Lieux & infrastructures', value: data.counts.places, sub: `${data.counts.activeLayers} couches actives`, icon: MapPin },
    { label: 'Utilisateurs inscrits', value: data.counts.users, sub: `${data.counts.activeUsers} actifs · ${data.counts.admins} admins`, icon: Users },
    { label: 'Jeux de données', value: `${data.counts.datasetsPublished} / ${data.counts.datasetsTotal}`, sub: 'Publiés / Total', icon: Layers },
    { label: 'Requêtes Vocales', value: data.counts.voiceCalls, sub: `${data.counts.voiceErrors} erreurs`, icon: Mic },
    { label: 'Appels Assistant IA', value: data.counts.aiCalls, sub: `${data.counts.aiErrors} repli/erreurs`, icon: Bot }
  ];

  return (
    <div className="space-y-6">
      {/* KPI Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="earth-card rounded-xl border p-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-emerald-800/75 dark:text-emerald-200/75">{k.label}</div>
                <div className="mt-1 font-display text-2xl font-bold text-emerald-950 dark:text-white tabular-nums">
                  {k.value}
                </div>
                <div className="mt-1 text-[11px] text-emerald-700/80 dark:text-amber-300/85">{k.sub}</div>
              </div>
              <div className="rounded-lg bg-emerald-100 p-2 text-emerald-800 dark:bg-emerald-900/60 dark:text-amber-300">
                <Icon className="h-5 w-5" />
              </div>
            </div>
          );
        })}
      </div>

      {/* System Service Status + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="earth-card rounded-xl border p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-emerald-950 dark:text-white flex items-center gap-2">
            <Activity className="h-4 w-4 text-emerald-600 dark:text-amber-400" />
            <span>État des services (mesures serveur réelles)</span>
          </h3>
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            {[
              ['Base SQLite', data.services.sqlite === 'operational' ? 'Opérationnelle' : data.services.sqlite, data.services.sqlite === 'operational'],
              ['Assistant Vocal', data.services.voiceAssistant === 'enabled' ? 'Activé' : 'Désactivé', data.services.voiceAssistant === 'enabled'],
              [
                'Moteur Gemini',
                data.services.aiAssistant === 'connected'
                  ? 'Connecté'
                  : data.services.aiAssistant === 'fallback_only'
                    ? 'Mode repli (clé absente)'
                    : 'Désactivé',
                data.services.aiAssistant === 'connected'
              ],
              ['Google Maps JS', data.services.googleMapsConfigured ? 'Clé présente' : 'Non configurée (OSM actif)', data.services.googleMapsConfigured]
            ].map(([name, statusText, ok]) => (
              <div
                key={String(name)}
                className="rounded-lg border border-emerald-900/10 bg-white/60 p-2.5 dark:border-emerald-500/20 dark:bg-[#061811]/75"
              >
                <div className="text-[11px] text-emerald-800/75 dark:text-emerald-200/70">{name}</div>
                <div className="mt-1 flex items-center gap-1.5 font-semibold text-emerald-950 dark:text-white">
                  {ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  ) : (
                    <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                  )}
                  <span className="truncate">{statusText}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="earth-card rounded-xl border p-4 space-y-3">
          <h3 className="font-display text-sm font-bold text-emerald-950 dark:text-white">Alertes & notifications techniques</h3>
          {data.alerts.length === 0 ? (
            <div className="rounded-lg bg-emerald-50/70 p-3 text-xs text-emerald-800 dark:bg-emerald-900/35 dark:text-emerald-200">
              Aucune alerte critique active. Tous les services principaux fonctionnent normalement.
            </div>
          ) : (
            <div className="space-y-2">
              {data.alerts.map((a, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-2 rounded-lg border border-amber-400/40 bg-amber-50/90 p-2.5 text-xs text-amber-950 dark:bg-amber-950/45 dark:text-amber-200"
                >
                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <span>{a.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="earth-card rounded-xl border p-4">
          <h3 className="font-display text-sm font-bold text-emerald-950 dark:text-white mb-3">
            Lieux répertoriés par catégorie
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.placesByCategory}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="category" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Lieux" fill="#059669" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="earth-card rounded-xl border p-4">
          <h3 className="font-display text-sm font-bold text-emerald-950 dark:text-white mb-3">
            Préfectures suivies par région
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.territoriesByRegion}>
                <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.2} />
                <XAxis dataKey="region_name" tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar dataKey="count" name="Préfectures" fill="#f59e0b" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Audit Operations */}
      <div className="earth-card rounded-xl border p-4">
        <h3 className="font-display text-sm font-bold text-emerald-950 dark:text-white mb-3">
          Dernières opérations sensibles enregistrées
        </h3>
        {data.recentAudit.length === 0 ? (
          <p className="text-xs text-emerald-800/75 dark:text-emerald-200/75">Aucune opération enregistrée pour le moment.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-emerald-900/15 dark:border-emerald-500/20 text-emerald-800/75 dark:text-emerald-200/75">
                <tr>
                  <th className="py-2 pr-3">Date</th>
                  <th className="py-2 pr-3">Acteur</th>
                  <th className="py-2 pr-3">Action</th>
                  <th className="py-2 pr-3">Résultat</th>
                  <th className="py-2">Détails</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15">
                {data.recentAudit.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2 pr-3 font-mono text-[11px] whitespace-nowrap">{entry.created_at}</td>
                    <td className="py-2 pr-3">{entry.actor_email}</td>
                    <td className="py-2 pr-3 font-semibold">{entry.action}</td>
                    <td className="py-2 pr-3">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                          entry.result === 'success'
                            ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200'
                            : 'bg-red-100 text-red-800 dark:bg-red-900/60 dark:text-red-200'
                        }`}
                      >
                        {entry.result}
                      </span>
                    </td>
                    <td className="py-2 text-emerald-900/75 dark:text-emerald-200/80">{entry.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
