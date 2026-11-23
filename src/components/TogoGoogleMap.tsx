/// <reference types="google.maps" />
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  APIProvider,
  Map as GoogleMap,
  AdvancedMarker,
  Pin,
  InfoWindow,
  useMap,
  useMapsLibrary,
  useApiLoadingStatus,
  APILoadingStatus,
  useAdvancedMarkerRef
} from '@vis.gl/react-google-maps';
import { MarkerClusterer, type Cluster } from '@googlemaps/markerclusterer';
import { RotateCcw, AlertTriangle, Map as MapIcon, Plus, Minus, Loader2 } from 'lucide-react';
import type { Place } from '../types';
import type { BoundaryLevel, ChoroplethTheme } from './TogoMap';
import { getZoneColorMeta } from '../utils/zoneColors';

export interface GeoFeatureCollection {
  type: string;
  metadata?: { source: string; license: string; referenceYear: string };
  features: Array<{
    type: string;
    properties: {
      shapeName?: string;
      territory_code?: string | null;
      territory_name?: string;
      region_code?: string | null;
      region_name?: string | null;
      population_total?: number | null;
      electricity_access_pct?: number | null;
      data_year?: string;
    };
    geometry: GeoJSON.Geometry;
  }>;
}

type GoogleMapViewType = 'roadmap' | 'terrain' | 'hybrid' | 'satellite';

interface TogoGoogleMapProps {
  geojson: GeoFeatureCollection | null;
  boundaryLevel: BoundaryLevel;
  choroplethTheme: ChoroplethTheme;
  places: Place[];
  selectedTerritoryCode: string | null;
  regionFilter?: string;
  focusCoords?: { lat: number; lng: number; zoom?: number } | null;
  zoomDeltaRequest?: { delta: number; seq: number } | null;
  onSelectTerritory: (code: string) => void;
  onViewportChange: (bbox: string, zoom: number) => void;
  onSwitchToOsm?: () => void;
}

const TOGO_CENTER = { lat: 8.6195, lng: 0.8248 };
const TOGO_INITIAL_ZOOM = 7;

function getChoroplethColor(
  theme: ChoroplethTheme,
  pop: number | null | undefined,
  elec: number | null | undefined,
  zoneKey?: string | null
): string {
  if (theme === 'zones') {
    return getZoneColorMeta(zoneKey).hex;
  }
  if (theme === 'energie') {
    if (elec === null || elec === undefined) return '#94a3b8';
    if (elec >= 85) return '#047857';
    if (elec >= 68) return '#10b981';
    if (elec >= 55) return '#f59e0b';
    return '#dc2626';
  }
  if (!pop) return '#94a3b8';
  if (pop >= 1500000) return '#065f46';
  if (pop >= 800000) return '#059669';
  if (pop >= 250000) return '#34d399';
  if (pop >= 120000) return '#6ee7b7';
  return '#a7f3d0';
}

function getCategoryPalette(cat: Place['category']): { bg: string; border: string; glyph: string } {
  switch (cat) {
    case 'sante':
      return { bg: '#dc2626', border: '#991b1b', glyph: '#ffffff' };
    case 'education':
      return { bg: '#2563eb', border: '#1e40af', glyph: '#ffffff' };
    case 'marche':
      return { bg: '#d97706', border: '#92400e', glyph: '#ffffff' };
    case 'energie':
      return { bg: '#7c3aed', border: '#5b21b6', glyph: '#ffffff' };
    case 'infrastructure':
      return { bg: '#0f766e', border: '#115e59', glyph: '#ffffff' };
    default:
      return { bg: '#059669', border: '#f59e0b', glyph: '#ffffff' };
  }
}

interface PlaceMarkerItemProps {
  place: Place;
  isSelected: boolean;
  setMarkerRef: (marker: google.maps.marker.AdvancedMarkerElement | null, key: string) => void;
  onSelect: (place: Place, marker: google.maps.marker.AdvancedMarkerElement | null) => void;
}

function PlaceMarkerItem({ place, isSelected, setMarkerRef, onSelect }: PlaceMarkerItemProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();
  const palette = getCategoryPalette(place.category);
  const key = String(place.id);

  useEffect(() => {
    setMarkerRef(marker, key);
    return () => {
      setMarkerRef(null, key);
    };
  }, [marker, key, setMarkerRef]);

  return (
    <AdvancedMarker
      ref={markerRef}
      position={{ lat: place.lat, lng: place.lng }}
      title={place.name}
      zIndex={isSelected ? 900 : place.category === 'chef_lieu' ? 300 : 150}
      onClick={() => onSelect(place, marker)}
    >
      <Pin
        background={isSelected ? '#f59e0b' : palette.bg}
        borderColor={isSelected ? '#ffffff' : palette.border}
        glyphColor={palette.glyph}
        scale={isSelected ? 1.15 : place.category === 'chef_lieu' ? 1.0 : 0.88}
      />
    </AdvancedMarker>
  );
}

interface InnerMapLayersProps {
  geojson: GeoFeatureCollection | null;
  boundaryLevel: BoundaryLevel;
  choroplethTheme: ChoroplethTheme;
  places: Place[];
  selectedTerritoryCode: string | null;
  regionFilter?: string;
  focusCoords?: { lat: number; lng: number; zoom?: number } | null;
  zoomDeltaRequest?: { delta: number; seq: number } | null;
  onSelectTerritory: (code: string) => void;
  onViewportChange: (bbox: string, zoom: number) => void;
  onHoverFeature: (info: { name: string; popLabel: string; elecLabel: string; zoneColorHex?: string; zoneColorLabel?: string } | null) => void;
}

function InnerGoogleMapLayers({
  geojson,
  boundaryLevel,
  choroplethTheme,
  places,
  selectedTerritoryCode,
  regionFilter,
  focusCoords,
  zoomDeltaRequest,
  onSelectTerritory,
  onViewportChange,
  onHoverFeature
}: InnerMapLayersProps) {
  const map = useMap();
  const markerLib = useMapsLibrary('marker');
  const [markers, setMarkers] = useState<Record<string, google.maps.marker.AdvancedMarkerElement>>({});
  const [selectedPlace, setSelectedPlace] = useState<Place | null>(null);
  const [selectedAnchor, setSelectedAnchor] = useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [hoveredCode, setHoveredCode] = useState<string | null>(null);

  const onSelectRef = useRefSafe(onSelectTerritory);
  const onViewportRef = useRefSafe(onViewportChange);
  const onHoverRef = useRefSafe(onHoverFeature);
  const pendingFocusFitRef = useRefSafe(false);

  // Sync GeoJSON features into google.maps.Data layer
  useEffect(() => {
    if (!map) return;
    map.data.forEach((feature: google.maps.Data.Feature) => {
      map.data.remove(feature);
    });
    if (geojson && geojson.features?.length) {
      map.data.addGeoJson(geojson as unknown as object);
    }
  }, [map, geojson]);

  // Apply choropleth / distinct zone color styling on GeoJSON boundaries
  useEffect(() => {
    if (!map) return;
    map.data.setStyle((feature: google.maps.Data.Feature) => {
      const code = feature.getProperty('territory_code') as string | null | undefined;
      const shapeName = feature.getProperty('shapeName') as string | undefined;
      const regionCode = feature.getProperty('region_code') as string | null | undefined;
      const pop = feature.getProperty('population_total') as number | null | undefined;
      const elec = feature.getProperty('electricity_access_pct') as number | null | undefined;
      const isSelected = Boolean(code && code === selectedTerritoryCode);
      const isHovered = Boolean(code && code === hoveredCode);
      const matchesRegion = Boolean(
        regionFilter && (regionCode === regionFilter || code === regionFilter)
      );
      const dimmedOutsideRegion = Boolean(regionFilter && !matchesRegion && !isSelected);
      const fillColor = getChoroplethColor(choroplethTheme, pop, elec, code || shapeName);

      return {
        fillColor,
        fillOpacity: dimmedOutsideRegion
          ? 0.14
          : isSelected
            ? 0.64
            : isHovered
              ? 0.56
              : matchesRegion
                ? 0.52
                : choroplethTheme === 'zones'
                  ? 0.44
                  : 0.30,
        strokeColor: isSelected ? '#f59e0b' : isHovered || matchesRegion ? '#fef3c7' : '#ecfdf5',
        strokeWeight: isSelected ? 2.9 : isHovered ? 2.2 : matchesRegion ? 1.8 : boundaryLevel === 'adm1' ? 1.5 : 0.9,
        strokeOpacity: dimmedOutsideRegion ? 0.28 : isSelected || isHovered || matchesRegion ? 0.98 : 0.78,
        clickable: true
      };
    });
  }, [map, choroplethTheme, boundaryLevel, selectedTerritoryCode, regionFilter, hoveredCode]);

  // GeoJSON data layer click (with smooth zoom-to-zone) & hover listeners
  useEffect(() => {
    if (!map) return;

    const clickListener = map.data.addListener('click', (event: google.maps.Data.MouseEvent) => {
      const code = event.feature.getProperty('territory_code') as string | null | undefined;
      const geom = event.feature.getGeometry();
      if (geom) {
        const bounds = new google.maps.LatLngBounds();
        geom.forEachLatLng((latLng) => bounds.extend(latLng));
        if (!bounds.isEmpty()) {
          map.fitBounds(bounds, { top: 56, right: 56, bottom: 80, left: 56 });
        }
      }
      if (code) {
        onSelectRef.current(code);
      }
    });

    const overListener = map.data.addListener('mouseover', (event: google.maps.Data.MouseEvent) => {
      const code = (event.feature.getProperty('territory_code') as string | null | undefined) || null;
      const shapeName = event.feature.getProperty('shapeName') as string | undefined;
      const name =
        (event.feature.getProperty('territory_name') as string | undefined) ||
        shapeName ||
        'Territoire';
      const pop = event.feature.getProperty('population_total') as number | null | undefined;
      const elec = event.feature.getProperty('electricity_access_pct') as number | null | undefined;
      const zoneColor = getZoneColorMeta(code || shapeName);

      setHoveredCode(code);
      onHoverRef.current({
        name,
        popLabel: pop ? `${Number(pop).toLocaleString('fr-FR')} hab. (2022)` : 'Donnée non disponible',
        elecLabel:
          elec !== null && elec !== undefined ? `~${elec}%` : 'Échelle régionale uniquement',
        zoneColorHex: zoneColor.hex,
        zoneColorLabel: zoneColor.labelFr
      });
    });

    const outListener = map.data.addListener('mouseout', () => {
      setHoveredCode(null);
      onHoverRef.current(null);
    });

    return () => {
      clickListener.remove();
      overListener.remove();
      outListener.remove();
    };
  }, [map, onSelectRef, onHoverRef]);

  // Emit viewport bbox & zoom on idle
  useEffect(() => {
    if (!map) return;
    const emit = () => {
      const b = map.getBounds();
      const z = map.getZoom();
      if (!b || z === undefined) return;
      const sw = b.getSouthWest();
      const ne = b.getNorthEast();
      const bbox = `${sw.lng().toFixed(4)},${sw.lat().toFixed(4)},${ne.lng().toFixed(4)},${ne.lat().toFixed(4)}`;
      onViewportRef.current(bbox, z);
    };
    const idleListener = map.addListener('idle', emit);
    return () => {
      idleListener.remove();
    };
  }, [map, onViewportRef]);

  useEffect(() => {
    if (focusCoords) {
      pendingFocusFitRef.current = true;
    }
  }, [focusCoords, pendingFocusFitRef]);

  // Fit bounds tightly onto requested region or territory polygons when GeoJSON is ready
  useEffect(() => {
    if (!map || !focusCoords || !pendingFocusFitRef.current) return;

    if (regionFilter || selectedTerritoryCode) {
      const bounds = new google.maps.LatLngBounds();
      let matchedCount = 0;
      map.data.forEach((feature: google.maps.Data.Feature) => {
        const code = feature.getProperty('territory_code') as string | null | undefined;
        const regCode = feature.getProperty('region_code') as string | null | undefined;
        const match =
          (regionFilter && (regCode === regionFilter || code === regionFilter)) ||
          (!regionFilter && selectedTerritoryCode && code === selectedTerritoryCode);
        if (match) {
          const geom = feature.getGeometry();
          if (geom) {
            geom.forEachLatLng((latLng) => bounds.extend(latLng));
            matchedCount += 1;
          }
        }
      });

      if (!bounds.isEmpty() && matchedCount > 0) {
        const waitingForAdm2 = boundaryLevel === 'adm2' && regionFilter && regionFilter !== 'REG-GL' && matchedCount === 1;
        map.fitBounds(bounds, { top: 56, right: 56, bottom: 84, left: 56 });
        if (!waitingForAdm2) {
          pendingFocusFitRef.current = false;
        }
        return;
      }
    }

    map.panTo({ lat: focusCoords.lat, lng: focusCoords.lng });
    if (focusCoords.zoom) {
      map.setZoom(focusCoords.zoom);
    }
  }, [map, focusCoords, geojson, boundaryLevel, regionFilter, selectedTerritoryCode, pendingFocusFitRef]);

  useEffect(() => {
    if (!map || !zoomDeltaRequest) return;
    const current = map.getZoom() ?? TOGO_INITIAL_ZOOM;
    map.setZoom(Math.min(Math.max(current + zoomDeltaRequest.delta, 6), 18));
  }, [map, zoomDeltaRequest]);

  // MarkerClusterer with pure AdvancedMarkerElement cluster icons (zero legacy google.maps.Marker)
  const clusterer = useMemo(() => {
    if (!map || !markerLib) return null;
    return new MarkerClusterer({
      map,
      renderer: {
        render: ({ count, position }: Cluster) => {
          const badge = document.createElement('div');
          badge.style.cssText =
            'display:flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:9999px;background:#059669;color:#ffffff;font-weight:700;font-size:12px;border:2px solid #f59e0b;box-shadow:0 6px 14px rgba(0,0,0,0.4);cursor:pointer;';
          badge.textContent = String(count);
          return new markerLib.AdvancedMarkerElement({
            position,
            content: badge,
            zIndex: 1000 + count
          });
        }
      }
    });
  }, [map, markerLib]);

  useEffect(() => {
    return () => {
      clusterer?.setMap(null);
    };
  }, [clusterer]);

  const setMarkerRef = useCallback(
    (marker: google.maps.marker.AdvancedMarkerElement | null, key: string) => {
      setMarkers((prev) => {
        if ((marker && prev[key] === marker) || (!marker && !prev[key])) {
          return prev;
        }
        if (marker) {
          return { ...prev, [key]: marker };
        }
        const next = { ...prev };
        delete next[key];
        return next;
      });
    },
    []
  );

  useEffect(() => {
    if (!clusterer) return;
    clusterer.clearMarkers();
    const list = Object.values(markers);
    if (list.length > 0) {
      clusterer.addMarkers(list);
    }
  }, [clusterer, markers]);

  const handleMarkerClick = useCallback(
    (place: Place, marker: google.maps.marker.AdvancedMarkerElement | null) => {
      setSelectedPlace(place);
      setSelectedAnchor(marker);
      if (map) {
        map.panTo({ lat: place.lat, lng: place.lng });
        if ((map.getZoom() ?? 7) < 10) {
          map.setZoom(11);
        }
      }
      onSelectRef.current(place.territory_code);
    },
    [map, onSelectRef]
  );

  return (
    <>
      {places.map((place) => (
        <PlaceMarkerItem
          key={place.id}
          place={place}
          isSelected={selectedPlace?.id === place.id}
          setMarkerRef={setMarkerRef}
          onSelect={handleMarkerClick}
        />
      ))}

      {selectedPlace && selectedAnchor && (
        <InfoWindow
          anchor={selectedAnchor}
          pixelOffset={[0, -6]}
          onCloseClick={() => {
            setSelectedPlace(null);
            setSelectedAnchor(null);
          }}
        >
          <div className="min-w-[200px] max-w-[260px] text-xs leading-relaxed text-slate-800">
            <div className="font-bold text-sm text-emerald-900 mb-0.5">{selectedPlace.name}</div>
            <div className="text-slate-600 mb-1">
              {selectedPlace.subcategory} · {selectedPlace.region_name}
            </div>
            <div className="text-[11px] text-slate-600">
              Statut : <span className="font-medium">{selectedPlace.operational_status}</span>
            </div>
            <div className="text-[11px] text-slate-500 mt-0.5">
              Source : {selectedPlace.source_name || selectedPlace.status_source}
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function useRefSafe<T>(value: T) {
  const [ref] = useState<{ current: T }>(() => ({ current: value }));
  ref.current = value;
  return ref;
}

function MapStatusGuard({
  onSwitchToOsm,
  authFailed
}: {
  onSwitchToOsm?: () => void;
  authFailed: boolean;
}) {
  const status = useApiLoadingStatus();
  const [timedOut, setTimedOut] = useState(false);

  useEffect(() => {
    if (status === APILoadingStatus.LOADED) {
      setTimedOut(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setTimedOut(true);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [status]);

  const isFailed =
    authFailed || status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE;

  if (isFailed) {
    return (
      <div className="absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#041710]/92 p-6 text-center backdrop-blur-md">
        <AlertTriangle className="h-8 w-8 text-amber-400 mb-3" />
        <h3 className="font-display text-base font-bold text-white">
          Carte Google Maps indisponible pour le moment
        </h3>
        <p className="mt-1.5 max-w-md text-xs text-emerald-100/80">
          L’API Google Maps n’a pas pu s’afficher dans ce navigateur (restriction réseau, clé ou quota). Basculez sur OpenStreetMap pour explorer et zoomer sur les zones du Togo.
        </p>
        {onSwitchToOsm && (
          <button
            type="button"
            onClick={onSwitchToOsm}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white shadow-md hover:bg-emerald-500"
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>Afficher la carte OpenStreetMap</span>
          </button>
        )}
      </div>
    );
  }

  if (status === APILoadingStatus.LOADING) {
    return (
      <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center bg-[#061c14]/75 p-4 text-center backdrop-blur-xs">
        <Loader2 className="h-7 w-7 animate-spin text-emerald-400 mb-2" />
        <p className="text-xs font-medium text-emerald-100">Chargement de la carte du Togo…</p>
        {timedOut && onSwitchToOsm && (
          <button
            type="button"
            onClick={onSwitchToOsm}
            className="pointer-events-auto mt-3 inline-flex items-center gap-1.5 rounded-lg border border-emerald-400/40 bg-[#082419]/90 px-3.5 py-1.5 text-xs font-semibold text-amber-300 hover:bg-emerald-900"
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>Basculer sur OpenStreetMap</span>
          </button>
        )}
      </div>
    );
  }

  return null;
}

function MapNavigationControls() {
  const map = useMap();

  const handleZoomIn = () => {
    if (!map) return;
    map.setZoom(Math.min((map.getZoom() ?? TOGO_INITIAL_ZOOM) + 1, 18));
  };

  const handleZoomOut = () => {
    if (!map) return;
    map.setZoom(Math.max((map.getZoom() ?? TOGO_INITIAL_ZOOM) - 1, 6));
  };

  const handleReset = () => {
    if (!map) return;
    map.panTo(TOGO_CENTER);
    map.setZoom(TOGO_INITIAL_ZOOM);
  };

  return (
    <div className="inline-flex items-center gap-1">
      <div className="inline-flex items-center rounded-lg border border-emerald-500/30 bg-[#071f16]/90 p-0.5 shadow-md backdrop-blur">
        <button
          type="button"
          onClick={handleZoomIn}
          aria-label="Zoomer sur la carte"
          title="Zoomer"
          className="rounded-md p-1.5 text-emerald-100 hover:bg-emerald-800/70 hover:text-white transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={handleZoomOut}
          aria-label="Dézoomer la carte"
          title="Dézoomer"
          className="rounded-md p-1.5 text-emerald-100 hover:bg-emerald-800/70 hover:text-white transition-colors"
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
      </div>
      <button
        type="button"
        onClick={handleReset}
        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-[#071f16]/90 px-3 py-1.5 text-xs font-medium text-emerald-50 shadow-md backdrop-blur transition-colors hover:bg-emerald-900 whitespace-nowrap shrink-0"
      >
        <RotateCcw className="h-3.5 w-3.5 text-amber-400" />
        <span>Recentrer sur le Togo</span>
      </button>
    </div>
  );
}

export function TogoGoogleMap({
  geojson,
  boundaryLevel,
  choroplethTheme,
  places,
  selectedTerritoryCode,
  regionFilter,
  focusCoords,
  zoomDeltaRequest,
  onSelectTerritory,
  onViewportChange,
  onSwitchToOsm
}: TogoGoogleMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [mapType, setMapType] = useState<GoogleMapViewType>('hybrid');
  const [hoverInfo, setHoverInfo] = useState<{
    name: string;
    popLabel: string;
    elecLabel: string;
    zoneColorHex?: string;
    zoneColorLabel?: string;
  } | null>(null);
  const [authFailed, setAuthFailed] = useState(false);

  const zoneLegendItems = useMemo(() => {
    return (geojson?.features || [])
      .filter((f) => {
        const p = f.properties;
        if (!p.territory_code) return false;
        if (regionFilter) return p.region_code === regionFilter || p.territory_code === regionFilter;
        return true;
      })
      .slice(0, 8)
      .map((f) => ({
        code: f.properties.territory_code || f.properties.shapeName || '',
        name: f.properties.territory_name || f.properties.shapeName || 'Zone',
        color: getZoneColorMeta(f.properties.territory_code || f.properties.shapeName).hex
      }));
  }, [geojson, regionFilter]);

  useEffect(() => {
    const onAuthFailure = () => setAuthFailed(true);
    window.addEventListener('gmp-auth-failure', onAuthFailure);
    return () => {
      window.removeEventListener('gmp-auth-failure', onAuthFailure);
    };
  }, []);

  if (!apiKey || apiKey.trim() === '') {
    return (
      <div className="relative flex flex-1 h-[540px] lg:h-full w-full min-h-[540px] flex-col items-center justify-center bg-[#061c14] p-6 text-center">
        <AlertTriangle className="h-8 w-8 text-amber-400 mb-3" />
        <h3 className="font-display text-base font-bold text-white">
          Clé Google Maps Platform non configurée
        </h3>
        <p className="mt-1.5 max-w-md text-xs text-emerald-100/80">
          La variable <code className="font-mono text-amber-300">VITE_GOOGLE_MAPS_API_KEY</code> n’est pas active dans cet environnement. Vous pouvez utiliser la carte OpenStreetMap en un clic.
        </p>
        {onSwitchToOsm && (
          <button
            type="button"
            onClick={onSwitchToOsm}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            <MapIcon className="h-3.5 w-3.5" />
            <span>Utiliser OpenStreetMap (Leaflet)</span>
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative flex-1 w-full h-[540px] lg:h-full min-h-[540px]">
      <APIProvider
        apiKey={apiKey}
        language="fr"
        region="TG"
        libraries={['marker']}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          defaultCenter={TOGO_CENTER}
          defaultZoom={TOGO_INITIAL_ZOOM}
          minZoom={6}
          maxZoom={18}
          mapTypeId={mapType}
          gestureHandling="greedy"
          disableDefaultUI={false}
          mapTypeControl={false}
          streetViewControl={true}
          fullscreenControl={true}
          style={{ width: '100%', height: '100%', minHeight: '540px' }}
        >
          <InnerGoogleMapLayers
            geojson={geojson}
            boundaryLevel={boundaryLevel}
            choroplethTheme={choroplethTheme}
            places={places}
            selectedTerritoryCode={selectedTerritoryCode}
            regionFilter={regionFilter}
            focusCoords={focusCoords}
            zoomDeltaRequest={zoomDeltaRequest}
            onSelectTerritory={onSelectTerritory}
            onViewportChange={onViewportChange}
            onHoverFeature={setHoverInfo}
          />

          {/* Top-right Map Type + Zoom + Reset controls */}
          <div className="pointer-events-auto absolute right-14 top-3 z-20 flex flex-wrap items-center justify-end gap-2">
            <div className="inline-flex items-center rounded-lg border border-emerald-500/30 bg-[#071f16]/90 p-0.5 shadow-md backdrop-blur">
              {(
                [
                  ['hybrid', 'Hybride'],
                  ['terrain', 'Relief'],
                  ['roadmap', 'Plan'],
                  ['satellite', 'Satellite']
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setMapType(mode)}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    mapType === mode
                      ? 'bg-emerald-600 text-white'
                      : 'text-emerald-100/80 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <MapNavigationControls />
          </div>
        </GoogleMap>

        <MapStatusGuard onSwitchToOsm={onSwitchToOsm} authFailed={authFailed} />
      </APIProvider>

      {/* Hover Tooltip Card */}
      {hoverInfo && (
        <div className="pointer-events-none absolute left-3 top-3 z-20 rounded-lg border border-amber-400/40 bg-[#071f16]/95 px-3 py-2 text-xs text-emerald-50 shadow-lg backdrop-blur">
          <div className="flex items-center gap-1.5 font-bold text-amber-300">
            {hoverInfo.zoneColorHex && (
              <span
                className="h-2.5 w-2.5 rounded-sm shrink-0"
                style={{ backgroundColor: hoverInfo.zoneColorHex }}
              />
            )}
            <span>{hoverInfo.name}</span>
          </div>
          <div className="mt-0.5 text-[11px]">Population : {hoverInfo.popLabel}</div>
          <div className="text-[11px] text-emerald-200/85">Électricité : {hoverInfo.elecLabel}</div>
          <div className="mt-1 text-[10px] text-amber-200/80">
            {hoverInfo.zoneColorLabel ? `Zone ${hoverInfo.zoneColorLabel} · ` : ''}Cliquez pour zoomer
          </div>
        </div>
      )}

      {/* Floating Legend */}
      <div className="hidden sm:block absolute bottom-6 left-3 z-20 rounded-lg border border-emerald-500/25 bg-[#071f16]/92 p-3 text-[11px] text-emerald-100 shadow-lg backdrop-blur max-w-[285px]">
        <div className="font-semibold text-white mb-1.5 flex items-center justify-between gap-2">
          <span>
            {choroplethTheme === 'zones'
              ? 'Zones territoriales (couleurs distinctes)'
              : choroplethTheme === 'energie'
                ? 'Accès à l’électricité (2024)'
                : 'Population RGPH-5 (2022)'}
          </span>
        </div>
        {choroplethTheme === 'zones' ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {zoneLegendItems.map((item) => (
              <span key={item.code} className="flex items-center gap-1.5 truncate">
                <span className="h-2.5 w-2.5 rounded-sm shrink-0" style={{ backgroundColor: item.color }} />
                <span className="truncate">{item.name}</span>
              </span>
            ))}
          </div>
        ) : choroplethTheme === 'energie' ? (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#047857]" /> ≥ 85%</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#10b981]" /> 68–84%</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#f59e0b]" /> 55–67%</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#dc2626]" /> &lt; 55%</span>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 tabular-nums">
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#065f46]" /> ≥ 1,5 M</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#059669]" /> 800k–1,5 M</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#34d399]" /> 250k–800k</span>
            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-[#6ee7b7]" /> &lt; 250k</span>
          </div>
        )}
        <div className="mt-2 pt-1.5 border-t border-emerald-500/20 flex flex-wrap gap-x-2.5 gap-y-1 text-[10px]">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#059669] ring-1 ring-amber-400" /> Chef-lieu</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#dc2626]" /> Santé</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#2563eb]" /> Éducation</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d97706]" /> Marché</span>
        </div>
      </div>
    </div>
  );
}
