import { useQuery } from '@tanstack/react-query';
import { ExternalLink, FileCode2, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../api';
import type { SourceDoc } from '../types';

export function SourcesPage() {
  const query = useQuery({
    queryKey: ['sources-catalog'],
    queryFn: () => apiFetch<{ sources: SourceDoc[] }>('/api/sources')
  });

  const sources = query.data?.sources || [];

  return (
    <div className="mx-auto w-full max-w-[1300px] px-4 py-8 sm:px-6 space-y-8">
      <div className="earth-enter flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-emerald-950 dark:text-white">
            Sources, licences et limites méthodologiques
          </h1>
          <p className="mt-1 text-sm text-emerald-900/75 dark:text-emerald-200/75 max-w-3xl">
            Traçabilité intégrale des jeux de données mobilisés par AGNIGBAN IA. Aucune statistique, coordonnée ou frontière n’est inventée : les champs manquants affichent « Donnée non disponible » et les échantillons d’illustration sont marqués « DÉMONSTRATION — valeur fictive ».
          </p>
        </div>

        <a
          href="/api/docs"
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/15 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-950 hover:bg-emerald-50 dark:border-emerald-500/25 dark:bg-[#0d281e] dark:text-emerald-50 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
        >
          <FileCode2 className="h-4 w-4 text-emerald-700 dark:text-amber-400" />
          <span>Documentation OpenAPI / Swagger</span>
        </a>
      </div>

      {/* Sources Table */}
      <div className="earth-card earth-enter-delay-1 overflow-x-auto rounded-xl border">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-emerald-900/15 bg-emerald-50/70 text-xs font-semibold text-emerald-900 dark:border-emerald-500/20 dark:bg-[#071a13]/85 dark:text-amber-300">
            <tr>
              <th className="px-4 py-3">Jeu de données & Producteur</th>
              <th className="px-4 py-3">Année réf.</th>
              <th className="px-4 py-3">Licence</th>
              <th className="px-4 py-3">Couverture</th>
              <th className="px-4 py-3">Limites connues</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 align-top">
            {sources.map((src) => (
              <tr key={src.id} className="hover:bg-emerald-50/60 dark:hover:bg-emerald-900/30">
                <td className="px-4 py-3.5 max-w-xs">
                  <div className="font-semibold text-emerald-950 dark:text-white">{src.name}</div>
                  <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 mt-0.5">{src.producer}</div>
                  <a
                    href={src.url}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline dark:text-amber-300"
                  >
                    <span>{src.url}</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </td>
                <td className="px-4 py-3.5 font-mono text-xs text-emerald-900 dark:text-emerald-100 whitespace-nowrap">
                  {src.reference_year}
                </td>
                <td className="px-4 py-3.5 text-xs text-emerald-900/80 dark:text-emerald-100/80 max-w-[180px]">{src.license}</td>
                <td className="px-4 py-3.5 text-xs text-emerald-900/80 dark:text-emerald-100/80 max-w-[220px]">{src.coverage}</td>
                <td className="px-4 py-3.5 text-xs text-emerald-900/75 dark:text-emerald-200/75 max-w-sm leading-relaxed">
                  {src.limits}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Reference Cartographic Plate + Verification Principle */}
      <div className="earth-enter-delay-2 grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <div className="earth-card rounded-xl border p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-emerald-950 dark:text-white">
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-amber-400" />
            <span>Charte de fiabilité territoriale AGNIGBAN IA</span>
          </div>
          <ul className="space-y-2 text-xs text-emerald-900/80 dark:text-emerald-100/80 leading-relaxed">
            <li>• <strong>Démographie RGPH-5 (2022)</strong> : Effectifs exacts publiés par l’INSEED Togo pour les 5 régions, le District Autonome du Grand Lomé et les 39 préfectures (8 095 498 habitants).</li>
            <li>• <strong>Limites administratives</strong> : Polygones issus exclusivement de geoBoundaries / OpenStreetMap (Wambacher), sans création de frontières fictives pour les subdivisions post-2017.</li>
            <li>• <strong>Cartographie interactive</strong> : Vue virtuelle Google Maps Platform (Satellite, Relief, Hybride, Plan) et vue OpenStreetMap (Leaflet) proposées séparément avec attributions respectives.</li>
            <li>• <strong>Séparation stricte</strong> : Les indicateurs d’exemple (FSI/FRI) sont marqués « DÉMONSTRATION — valeur fictive » et isolés des données officielles.</li>
          </ul>
        </div>

        <div className="earth-card rounded-xl border p-5 space-y-3">
          <h2 className="font-display text-base font-bold text-emerald-950 dark:text-white">
            Carte topographique de référence du Togo (document fourni)
          </h2>
          <p className="text-xs text-emerald-900/70 dark:text-emerald-200/70">
            Utilisée comme repère visuel pour la vérification de cohérence des chefs-lieux régionaux et préfectoraux (Dapaong, Kara, Sokodé, Atakpamé, Tsévié, Lomé).
          </p>
          <div className="overflow-hidden rounded-lg border border-emerald-900/15 dark:border-emerald-500/20 max-h-96 flex justify-center bg-emerald-50/50 dark:bg-[#071a13]">
            <img
              src="/assets/aistudio/image_9785a2de.png"
              alt="Carte géographique de référence des régions et villes principales du Togo"
              referrerPolicy="no-referrer"
              className="max-h-96 w-auto object-contain"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
