import { useState, useCallback, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Search,
  Layers,
  MapPin,
  FileText,
  Download,
  Heart,
  GitCompareArrows,
  AlertCircle,
  Eye,
  Map as MapIcon,
  Globe2,
  MessageCircle,
  ChevronRight,
  ZoomIn
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { apiFetch } from '../api';
import { useI18n } from '../i18n';
import { useAuth } from '../authContext';
import { useVoice } from '../voiceContext';
import { usePlatformConfig } from '../platformConfigContext';
import { TogoMap, type BoundaryLevel, type ChoroplethTheme } from '../components/TogoMap';
import { TogoGoogleMap } from '../components/TogoGoogleMap';
import type { Territory, Place, Indicator } from '../types';

const PLACE_CATEGORIES = [
  { id: 'all', label: 'Tout' },
  { id: 'chef_lieu', label: 'Chefs-lieux' },
  { id: 'sante', label: 'Santé' },
  { id: 'education', label: 'Éducation' },
  { id: 'marche', label: 'Marchés' },
  { id: 'energie', label: 'Énergie' },
  { id: 'infrastructure', label: 'Infrastructures' }
] as const;

type MapEngine = 'google' | 'osm';

export function MapWorkspace() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { token, isFavorite, toggleFavorite, recordSearch } = useAuth();
  const { pendingMapAction, consumeMapAction, setActiveTerritoryCode } = useVoice();
  const { layers } = usePlatformConfig();

  const [mapEngine, setMapEngine] = useState<MapEngine>('google');
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [regionFilter, setRegionFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [boundaryLevel, setBoundaryLevel] = useState<BoundaryLevel>('adm1');
  const [choroplethTheme, setChoroplethTheme] = useState<ChoroplethTheme>('population');
  const [bbox, setBbox] = useState('-0.5,5.8,2.2,11.3');
  const [zoom, setZoom] = useState(7);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [focusCoords, setFocusCoords] = useState<{ lat: number; lng: number; zoom?: number } | null>(null);
  const [zoomDeltaRequest, setZoomDeltaRequest] = useState<{ delta: number; seq: number } | null>(null);
  const [accessibleTextMode, setAccessibleTextMode] = useState(false);
  const [favNotice, setFavNotice] = useState<string | null>(null);

  useEffect(() => {
    setActiveTerritoryCode(selectedCode);
  }, [selectedCode, setActiveTerritoryCode]);

  useEffect(() => {
    if (!pendingMapAction) return;
    if (pendingMapAction.boundaryLevel) setBoundaryLevel(pendingMapAction.boundaryLevel);
    if (pendingMapAction.choroplethTheme) setChoroplethTheme(pendingMapAction.choroplethTheme);
    if (pendingMapAction.categoryFilter !== undefined) setCategoryFilter(pendingMapAction.categoryFilter);
    if (pendingMapAction.regionFilter !== undefined) setRegionFilter(pendingMapAction.regionFilter);
    if (pendingMapAction.searchQuery !== undefined) {
      setSearchInput(pendingMapAction.searchQuery);
      setDebouncedSearch(pendingMapAction.searchQuery.trim());
    }
    if (pendingMapAction.selectTerritoryCode !== undefined) setSelectedCode(pendingMapAction.selectTerritoryCode);
    if (pendingMapAction.focusCoords) setFocusCoords({ ...pendingMapAction.focusCoords });
    if (pendingMapAction.resetView) {
      setSearchInput('');
      setDebouncedSearch('');
      setSelectedCode(null);
      setRegionFilter('');
      setBoundaryLevel('adm1');
      setFocusCoords({ lat: 8.6195, lng: 0.8248, zoom: 7 });
    }
    if (pendingMapAction.zoomDelta) {
      setZoomDeltaRequest({ delta: pendingMapAction.zoomDelta, seq: Date.now() });
    }
    consumeMapAction();
  }, [pendingMapAction, consumeMapAction]);

  useEffect(() => {
    const id = setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 220);
    return () => clearTimeout(id);
  }, [searchInput]);

  // Fetch verified GeoJSON layer
  const geoQuery = useQuery({
    queryKey: ['geojson', boundaryLevel],
    queryFn: () => apiFetch<any>(`/api/geojson/${boundaryLevel}`)
  });

  // Search territories
  const searchQuery = useQuery({
    queryKey: ['territories-search', debouncedSearch, regionFilter],
    queryFn: () => {
      const params = new URLSearchParams();
      if (debouncedSearch) params.set('q', debouncedSearch);
      if (regionFilter) params.set('region', regionFilter);
      params.set('limit', '60');
      return apiFetch<{ territories: Territory[]; places: Place[] }>(`/api/territoires/search?${params.toString()}`);
    }
  });

  // Synchronized places query by visible map bounding box & zoom
  const placesQuery = useQuery({
    queryKey: ['places-bbox', bbox, zoom, categoryFilter, debouncedSearch],
    queryFn: () => {
      const params = new URLSearchParams({
        bbox,
        zoom: String(zoom),
        category: categoryFilter,
        limit: '120'
      });
      if (debouncedSearch) params.set('q', debouncedSearch);
      return apiFetch<{ items: Place[]; total: number; zoom: number }>(`/api/lieux?${params.toString()}`);
    }
  });

  // Selected territory detail preview
  const detailQuery = useQuery({
    queryKey: ['territory-preview', selectedCode],
    enabled: Boolean(selectedCode),
    queryFn: () =>
      apiFetch<{ territory: Territory; indicators: Indicator[]; places: Place[] }>(
        `/api/territoires/${encodeURIComponent(selectedCode!)}`
      )
  });

  const handleViewportChange = useCallback((nextBbox: string, nextZoom: number) => {
    setBbox(nextBbox);
    setZoom(nextZoom);
  }, []);

  const handleSelectTerritory = useCallback(
    (code: string, coords?: { lat: number; lng: number; zoom?: number }) => {
      setSelectedCode(code);
      if (coords) {
        setFocusCoords(coords);
      }
      if (token && debouncedSearch) {
        recordSearch(debouncedSearch, code);
      }
    },
    [token, debouncedSearch, recordSearch]
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const first = searchQuery.data?.territories?.[0];
    if (first) {
      handleSelectTerritory(first.code, { lat: first.lat, lng: first.lng, zoom: first.type === 'region' ? 8 : 10 });
      if (token && searchInput.trim()) {
        recordSearch(searchInput.trim(), first.code);
      }
    }
  };

  const handleFavClick = async (code: string) => {
    setFavNotice(null);
    try {
      await toggleFavorite(code);
    } catch (err) {
      setFavNotice(err instanceof Error ? err.message : 'Connexion requise.');
    }
  };

  const rawPlaces = placesQuery.data?.items || [];
  const visibleCategorySet = new Set(
    layers.filter((l) => l.layer_type === 'markers' && l.is_visible === 1).map((l) => l.category)
  );
  const visiblePlaces =
    layers.length > 0 ? rawPlaces.filter((p) => visibleCategorySet.has(p.category)) : rawPlaces;
  const matchingTerritories = searchQuery.data?.territories || [];

  return (
    <div className="flex flex-1 flex-col lg:flex-row lg:h-[calc(100vh-104px)] lg:overflow-hidden">
      {/* Left Sidebar (below map on <lg so the interactive map is immediately visible) */}
      <motion.aside
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
        className="order-2 lg:order-1 w-full lg:w-[400px] shrink-0 max-h-[520px] lg:max-h-none border-t lg:border-t-0 lg:border-r border-emerald-900/15 bg-white/85 dark:border-emerald-500/20 dark:bg-gradient-to-b dark:from-[#0a2a1e]/88 dark:to-[#051811]/92 backdrop-blur-xl flex flex-col overflow-hidden"
      >
        {/* Search & Filters */}
        <div className="p-4 border-b border-emerald-900/10 dark:border-emerald-500/15 space-y-3">
          {/* Unmixed Map Engine Switcher (Google Maps Virtual vs OpenStreetMap) */}
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-emerald-800/80 dark:text-amber-300/90">
              Moteur cartographique
            </span>
            <div className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/15 bg-emerald-50/70 p-0.5 dark:border-emerald-500/25 dark:bg-[#071a13]">
              <button
                type="button"
                onClick={() => {
                  setAccessibleTextMode(false);
                  setMapEngine('google');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  mapEngine === 'google' && !accessibleTextMode
                    ? 'bg-emerald-700 text-white shadow-sm dark:bg-emerald-600'
                    : 'text-emerald-900/70 hover:text-emerald-950 dark:text-emerald-200/75 dark:hover:text-white'
                }`}
              >
                <Globe2 className="h-3 w-3" />
                <span>Google Maps</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setAccessibleTextMode(false);
                  setMapEngine('osm');
                }}
                className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  mapEngine === 'osm' && !accessibleTextMode
                    ? 'bg-emerald-700 text-white shadow-sm dark:bg-emerald-600'
                    : 'text-emerald-900/70 hover:text-emerald-950 dark:text-emerald-200/75 dark:hover:text-white'
                }`}
              >
                <MapIcon className="h-3 w-3" />
                <span>OpenStreetMap</span>
              </button>
            </div>
          </div>

          <form onSubmit={handleSearchSubmit} className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-emerald-700/60 dark:text-emerald-400/70" />
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={t('searchPlaceholder')}
              aria-label="Rechercher un territoire ou une infrastructure"
              className="w-full rounded-lg border border-emerald-900/15 bg-emerald-50/50 py-2 pl-9 pr-3 text-sm text-emerald-950 placeholder:text-emerald-800/45 focus:border-emerald-600 focus:bg-white focus:outline-none dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-50 dark:placeholder:text-emerald-200/40 dark:focus:border-amber-400"
            />
          </form>

          {/* Region + Accessibility text mode */}
          <div className="grid grid-cols-2 gap-2">
            <select
              value={regionFilter}
              onChange={(e) => setRegionFilter(e.target.value)}
              aria-label="Filtrer par région"
              className="rounded-lg border border-emerald-900/15 bg-white px-2.5 py-1.5 text-xs font-medium text-emerald-950 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-100"
            >
              <option value="">Toutes les régions</option>
              <option value="REG-GL">Grand Lomé</option>
              <option value="REG-MAR">Maritime</option>
              <option value="REG-PLA">Plateaux</option>
              <option value="REG-CEN">Centrale</option>
              <option value="REG-KAR">Kara</option>
              <option value="REG-SAV">Savanes</option>
            </select>

            <button
              type="button"
              onClick={() => setAccessibleTextMode((v) => !v)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-900/15 bg-emerald-50/70 px-2.5 py-1.5 text-xs font-medium text-emerald-900 transition-colors hover:bg-emerald-100 dark:border-emerald-500/25 dark:bg-[#071a13] dark:text-emerald-100 dark:hover:bg-emerald-900/50 whitespace-nowrap shrink-0"
            >
              {accessibleTextMode ? <MapIcon className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              <span>{accessibleTextMode ? t('mapView') : t('textAlternative')}</span>
            </button>
          </div>

          {/* Layer Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex items-center gap-1 rounded-lg bg-emerald-100/70 p-0.5 dark:bg-[#071a13] border border-transparent dark:border-emerald-500/20">
              <Layers className="ml-1.5 h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              <button
                type="button"
                onClick={() => setBoundaryLevel('adm1')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  boundaryLevel === 'adm1'
                    ? 'bg-white text-emerald-950 shadow-sm dark:bg-emerald-700 dark:text-white'
                    : 'text-emerald-800/75 dark:text-emerald-200/70'
                }`}
              >
                Régions
              </button>
              <button
                type="button"
                onClick={() => setBoundaryLevel('adm2')}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  boundaryLevel === 'adm2'
                    ? 'bg-white text-emerald-950 shadow-sm dark:bg-emerald-700 dark:text-white'
                    : 'text-emerald-800/75 dark:text-emerald-200/70'
                }`}
              >
                Préfectures
              </button>
            </div>

            <div className="inline-flex items-center gap-1 rounded-lg bg-emerald-100/70 p-0.5 dark:bg-[#071a13] border border-transparent dark:border-emerald-500/20">
              <button
                type="button"
                onClick={() => setChoroplethTheme('population')}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  choroplethTheme === 'population'
                    ? 'bg-emerald-700 text-white dark:bg-amber-500 dark:text-[#071a13]'
                    : 'text-emerald-800/75 dark:text-emerald-200/70'
                }`}
              >
                Population
              </button>
              <button
                type="button"
                onClick={() => setChoroplethTheme('energie')}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  choroplethTheme === 'energie'
                    ? 'bg-emerald-700 text-white dark:bg-amber-500 dark:text-[#071a13]'
                    : 'text-emerald-800/75 dark:text-emerald-200/70'
                }`}
              >
                Électricité
              </button>
              <button
                type="button"
                onClick={() => setChoroplethTheme('zones')}
                className={`rounded-md px-2 py-1 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  choroplethTheme === 'zones'
                    ? 'bg-emerald-700 text-white dark:bg-amber-500 dark:text-[#071a13]'
                    : 'text-emerald-800/75 dark:text-emerald-200/70'
                }`}
              >
                Zones
              </button>
            </div>
          </div>

          {/* Category segmented filter */}
          <div className="flex flex-wrap gap-1">
            {PLACE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  categoryFilter === cat.id
                    ? 'bg-emerald-900 text-white dark:bg-emerald-500 dark:text-[#071a13] font-semibold'
                    : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:bg-[#0d281e] dark:text-emerald-200/80 dark:hover:bg-emerald-900/60'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Synchronized Results List */}
        <div className="flex-1 overflow-y-auto divide-y divide-emerald-900/10 dark:divide-emerald-500/15">
          {(searchQuery.isLoading || placesQuery.isLoading) && (
            <div className="p-4 text-xs text-emerald-800/70 dark:text-emerald-200/70">{t('loading')}</div>
          )}

          {(searchQuery.isError || placesQuery.isError) && (
            <div className="p-4 text-xs text-red-700 dark:text-red-400 flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5">
                <AlertCircle className="h-4 w-4" />
                Erreur de chargement des données.
              </span>
              <button
                type="button"
                onClick={() => {
                  searchQuery.refetch();
                  placesQuery.refetch();
                }}
                className="underline font-medium"
              >
                {t('retry')}
              </button>
            </div>
          )}

          {/* Matching Territories Section */}
          <div className="px-4 py-2.5 bg-emerald-50/70 dark:bg-[#071a13]/75 flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              Territoires ({matchingTerritories.length})
            </span>
            <span className="text-[11px] text-emerald-800/70 dark:text-amber-300/80 tabular-nums">RGPH-5 2022</span>
          </div>

          {matchingTerritories.slice(0, 12).map((terr) => (
            <div
              key={terr.code}
              className={`px-4 py-2.5 transition-colors hover:bg-emerald-50/70 dark:hover:bg-emerald-900/35 ${
                selectedCode === terr.code ? 'bg-emerald-100/70 dark:bg-emerald-800/40' : ''
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    handleSelectTerritory(terr.code, {
                      lat: terr.lat,
                      lng: terr.lng,
                      zoom: terr.type === 'region' ? 8 : 10
                    })
                  }
                  className="text-left flex-1 min-w-0"
                >
                  <div className="text-sm font-semibold text-emerald-950 dark:text-white truncate">{terr.name}</div>
                  <div className="text-xs text-emerald-800/70 dark:text-emerald-200/70 mt-0.5 tabular-nums">
                    {terr.type === 'region' ? 'Région' : 'Préfecture'} · {terr.region_name} ·{' '}
                    {terr.population_total.toLocaleString('fr-FR')} hab.
                  </div>
                </button>
                <Link
                  to={`/territoire/${terr.code}`}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-900/15 px-2 py-1 text-[11px] font-medium text-emerald-900 hover:bg-white dark:border-emerald-500/30 dark:text-emerald-100 dark:hover:bg-emerald-900/60 whitespace-nowrap shrink-0"
                >
                  <span>Fiche</span>
                  <ChevronRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          ))}

          {/* Synchronized Visible Places Section */}
          <div className="px-4 py-2.5 bg-emerald-50/70 dark:bg-[#071a13]/75 flex items-center justify-between">
            <span className="text-xs font-semibold text-emerald-900 dark:text-emerald-200">
              Lieux visibles dans la zone ({placesQuery.data?.total ?? 0})
            </span>
            <span className="text-[11px] text-emerald-800/70 dark:text-amber-300/80 tabular-nums">Zoom {zoom}</span>
          </div>

          {visiblePlaces.length === 0 && !placesQuery.isLoading && (
            <div className="p-4 text-xs text-emerald-800/70 dark:text-emerald-200/70">
              Aucun lieu répertorié dans cette emprise pour le filtre sélectionné. Zoomez ou réinitialisez les filtres.
            </div>
          )}

          {visiblePlaces.map((place) => (
            <button
              key={place.id}
              type="button"
              onClick={() => handleSelectTerritory(place.territory_code, { lat: place.lat, lng: place.lng, zoom: 12 })}
              className="w-full text-left px-4 py-2.5 transition-colors hover:bg-emerald-50/70 dark:hover:bg-emerald-900/35 flex items-start gap-2.5"
            >
              <MapPin className="h-4 w-4 text-emerald-700 dark:text-amber-400 mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-emerald-950 dark:text-white truncate">{place.name}</div>
                <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">
                  {place.subcategory} · {place.region_name}
                </div>
              </div>
            </button>
          ))}
        </div>
      </motion.aside>

      {/* Main Map Area or Accessible Text Alternative */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
        className="order-1 lg:order-2 relative flex-1 flex flex-col h-[540px] min-h-[540px] lg:h-full bg-[#dceadf] dark:bg-[#061c14]"
      >
        {geoQuery.isError ? (
          <div className="flex flex-1 flex-col items-center justify-center p-6 text-center">
            <p className="text-sm text-red-700 dark:text-red-400 mb-3">
              Impossible de charger les limites géographiques du Togo.
            </p>
            <button
              type="button"
              onClick={() => geoQuery.refetch()}
              className="rounded-lg bg-emerald-700 px-4 py-2 text-xs font-semibold text-white"
            >
              {t('retry')}
            </button>
          </div>
        ) : accessibleTextMode ? (
          <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-[#092118]">
            <div className="max-w-4xl mx-auto space-y-4">
              <div>
                <h1 className="font-display text-xl font-bold text-emerald-950 dark:text-white">
                  Alternative textuelle accessible — Territoires et lieux visibles du Togo
                </h1>
                <p className="text-sm text-emerald-800/75 dark:text-emerald-200/75 mt-1">
                  Navigation clavier complète des données géographiques affichées sur la carte.
                </p>
              </div>
              <div className="overflow-x-auto border border-emerald-900/15 rounded-lg dark:border-emerald-500/20">
                <table className="w-full text-left text-xs">
                  <thead className="bg-emerald-50 dark:bg-[#071a13] border-b border-emerald-900/15 dark:border-emerald-500/20">
                    <tr>
                      <th className="px-3 py-2.5 font-semibold">Lieu / Infrastructure</th>
                      <th className="px-3 py-2.5 font-semibold">Catégorie</th>
                      <th className="px-3 py-2.5 font-semibold">Région</th>
                      <th className="px-3 py-2.5 font-semibold">Coordonnées</th>
                      <th className="px-3 py-2.5 font-semibold">Fiche</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-900/10 dark:divide-emerald-500/15 tabular-nums">
                    {visiblePlaces.map((p) => (
                      <tr key={p.id} className="hover:bg-emerald-50/60 dark:hover:bg-emerald-900/30">
                        <td className="px-3 py-2 font-medium text-emerald-950 dark:text-white">{p.name}</td>
                        <td className="px-3 py-2 text-emerald-800/80 dark:text-emerald-200/80">{p.subcategory}</td>
                        <td className="px-3 py-2 text-emerald-800/80 dark:text-emerald-200/80">{p.region_name}</td>
                        <td className="px-3 py-2 font-mono text-[11px]">
                          {p.lat.toFixed(4)}, {p.lng.toFixed(4)}
                        </td>
                        <td className="px-3 py-2">
                          <Link
                            to={`/territoire/${p.territory_code}`}
                            className="text-emerald-700 hover:underline font-medium dark:text-amber-300"
                          >
                            Ouvrir
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : mapEngine === 'google' ? (
          <TogoGoogleMap
            geojson={geoQuery.data ?? null}
            boundaryLevel={boundaryLevel}
            choroplethTheme={choroplethTheme}
            places={visiblePlaces}
            selectedTerritoryCode={selectedCode}
            regionFilter={regionFilter}
            focusCoords={focusCoords}
            zoomDeltaRequest={zoomDeltaRequest}
            onSelectTerritory={(code) => handleSelectTerritory(code)}
            onViewportChange={handleViewportChange}
            onSwitchToOsm={() => setMapEngine('osm')}
          />
        ) : (
          <TogoMap
            geojson={geoQuery.data ?? null}
            boundaryLevel={boundaryLevel}
            choroplethTheme={choroplethTheme}
            places={visiblePlaces}
            selectedTerritoryCode={selectedCode}
            regionFilter={regionFilter}
            focusCoords={focusCoords}
            zoomDeltaRequest={zoomDeltaRequest}
            onSelectTerritory={(code) => handleSelectTerritory(code)}
            onViewportChange={handleViewportChange}
          />
        )}

        {/* Territory Quick Inspector Drawer */}
        <AnimatePresence>
          {selectedCode && detailQuery.data && (
            <motion.div
              key={detailQuery.data.territory.code}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.98 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="earth-card absolute right-3 bottom-4 z-[410] w-[calc(100%-1.5rem)] sm:w-[400px] rounded-xl border p-4 shadow-2xl"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-medium text-emerald-800/75 dark:text-amber-300/90">
                    {detailQuery.data.territory.type === 'region' ? 'Région administrative' : 'Préfecture'} ·{' '}
                    {detailQuery.data.territory.region_name}
                  </div>
                  <h2 className="font-display text-lg font-bold text-emerald-950 dark:text-white">
                    {detailQuery.data.territory.name}
                  </h2>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      setFocusCoords({
                        lat: detailQuery.data!.territory.lat,
                        lng: detailQuery.data!.territory.lng,
                        zoom: detailQuery.data!.territory.type === 'region' ? 8 : 10
                      })
                    }
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-50 dark:text-amber-300 dark:hover:bg-emerald-900/50"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    <span>Zoomer</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCode(null)}
                    className="rounded-md px-2 py-1 text-xs text-emerald-800/75 hover:bg-emerald-50 dark:text-emerald-200/80 dark:hover:bg-emerald-900/50"
                  >
                    Fermer
                  </button>
                </div>
              </div>

              <div className="mt-3 grid grid-cols-2 gap-3 border-y border-emerald-900/10 py-3 dark:border-emerald-500/20 tabular-nums">
                <div>
                  <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">Population (2022)</div>
                  <div className="text-sm font-bold text-emerald-950 dark:text-white">
                    {detailQuery.data.territory.population_total.toLocaleString('fr-FR')} hab.
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-emerald-800/70 dark:text-emerald-200/70">Chef-lieu</div>
                  <div className="text-sm font-semibold text-emerald-950 dark:text-white">
                    {detailQuery.data.territory.chef_lieu}
                  </div>
                </div>
              </div>

              <p className="mt-2.5 text-[11px] text-emerald-900/75 dark:text-emerald-200/80 leading-relaxed">
                {detailQuery.data.territory.electricity_scope}
              </p>

              {favNotice && (
                <p className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">{favNotice}</p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-2">
                <Link
                  to={`/territoire/${detailQuery.data.territory.code}`}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 whitespace-nowrap shrink-0"
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>Fiche complète</span>
                </Link>

                <Link
                  to={`/assistant?territory=${encodeURIComponent(detailQuery.data.territory.code)}`}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-50 px-2.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 dark:bg-amber-500/15 dark:text-amber-300 dark:hover:bg-amber-500/25 whitespace-nowrap shrink-0"
                >
                  <MessageCircle className="h-3.5 w-3.5" />
                  <span>Discuter IA</span>
                </Link>

                <button
                  type="button"
                  onClick={() => navigate(`/comparateur?codes=${detailQuery.data!.territory.code}`)}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/15 px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
                >
                  <GitCompareArrows className="h-3.5 w-3.5" />
                  <span>Comparer</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleFavClick(detailQuery.data!.territory.code)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 ${
                    isFavorite(detailQuery.data.territory.code)
                      ? 'border-emerald-700 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/60 dark:text-amber-300 dark:border-amber-400/50'
                      : 'border-emerald-900/15 text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-900/40'
                  }`}
                >
                  <Heart className="h-3.5 w-3.5" />
                  <span>{isFavorite(detailQuery.data.territory.code) ? 'Favori' : 'Enregistrer'}</span>
                </button>

                <a
                  href={`/api/territoires/${detailQuery.data.territory.code}/export.csv`}
                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-900/15 px-2.5 py-1.5 text-xs font-medium text-emerald-900 hover:bg-emerald-50 dark:border-emerald-500/25 dark:text-emerald-100 dark:hover:bg-emerald-900/40 whitespace-nowrap shrink-0"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>CSV</span>
                </a>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.section>
    </div>
  );
}
