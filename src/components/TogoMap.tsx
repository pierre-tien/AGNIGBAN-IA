import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet.markercluster';
import { RotateCcw } from 'lucide-react';
import type { Place } from '../types';

import { getZoneColorMeta } from '../utils/zoneColors';

export type BoundaryLevel = 'adm1' | 'adm2';
export type ChoroplethTheme = 'population' | 'energie' | 'zones';

interface GeoFeatureCollection {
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

interface TogoMapProps {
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
}

const TOGO_CENTER: [number, number] = [8.6195, 0.8248];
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
    if (elec === null || elec === undefined) return '#cbd5e1';
    if (elec >= 85) return '#047857';
    if (elec >= 68) return '#10b981';
    if (elec >= 55) return '#f59e0b';
    return '#dc2626';
  }
  if (!pop) return '#cbd5e1';
  if (pop >= 1500000) return '#065f46';
  if (pop >= 800000) return '#059669';
  if (pop >= 250000) return '#34d399';
  if (pop >= 120000) return '#6ee7b7';
  return '#a7f3d0';
}

function getCategoryColor(cat: Place['category']): string {
  switch (cat) {
    case 'sante':
      return '#dc2626';
    case 'education':
      return '#1d4ed8';
    case 'marche':
      return '#d97706';
    case 'energie':
      return '#7c3aed';
    case 'infrastructure':
      return '#0f766e';
    default:
      return '#047857';
  }
}

export function TogoMap({
  geojson,
  boundaryLevel,
  choroplethTheme,
  places,
  selectedTerritoryCode,
  regionFilter,
  focusCoords,
  zoomDeltaRequest,
  onSelectTerritory,
  onViewportChange
}: TogoMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const geoLayerRef = useRef<L.GeoJSON | null>(null);
  const clusterLayerRef = useRef<L.MarkerClusterGroup | null>(null);

  const onSelectRef = useRef(onSelectTerritory);
  const onViewportRef = useRef(onViewportChange);
  onSelectRef.current = onSelectTerritory;
  onViewportRef.current = onViewportChange;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: TOGO_CENTER,
      zoom: TOGO_INITIAL_ZOOM,
      minZoom: 6,
      maxZoom: 17,
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors · Limites : geoBoundaries / OSM',
      maxZoom: 19
    }).addTo(map);

    const clusterGroup = L.markerClusterGroup({
      maxClusterRadius: 42,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      iconCreateFunction: (cluster) => {
        const count = cluster.getChildCount();
        return L.divIcon({
          html: `<div><span>${count}</span></div>`,
          className: 'marker-cluster marker-cluster-agnigban',
          iconSize: L.point(40, 40)
        });
      }
    });

    clusterGroup.addTo(map);
    mapRef.current = map;
    clusterLayerRef.current = clusterGroup;

    let disposed = false;

    const emitViewport = () => {
      if (disposed || mapRef.current !== map) return;
      try {
        if (!map.getPane('mapPane')) return;
        const b = map.getBounds();
        const bbox = `${b.getWest().toFixed(4)},${b.getSouth().toFixed(4)},${b.getEast().toFixed(4)},${b.getNorth().toFixed(4)}`;
        onViewportRef.current(bbox, map.getZoom());
      } catch {
        // Ignore calls while map pane is tearing down
      }
    };

    const resizeObserver = new ResizeObserver(() => {
      if (!disposed && mapRef.current === map) {
        map.invalidateSize({ animate: false });
      }
    });
    resizeObserver.observe(containerRef.current);

    map.on('moveend', emitViewport);
    map.on('zoomend', emitViewport);
    const initTimer = window.setTimeout(() => {
      if (!disposed) {
        map.invalidateSize({ animate: false });
        map.whenReady(emitViewport);
      }
    }, 120);

    return () => {
      disposed = true;
      window.clearTimeout(initTimer);
      resizeObserver.disconnect();
      map.off('moveend', emitViewport);
      map.off('zoomend', emitViewport);
      map.remove();
      mapRef.current = null;
      clusterLayerRef.current = null;
      geoLayerRef.current = null;
    };
  }, []);

  // Update GeoJSON boundaries & choropleth styling
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (geoLayerRef.current) {
      map.removeLayer(geoLayerRef.current);
      geoLayerRef.current = null;
    }

    if (!geojson || !geojson.features?.length) return;

    const layer = L.geoJSON(geojson as unknown as GeoJSON.GeoJsonObject, {
      style: (feature) => {
        const props = feature?.properties as GeoFeatureCollection['features'][number]['properties'] | undefined;
        const isSelected = Boolean(props?.territory_code && props.territory_code === selectedTerritoryCode);
        const matchesRegion = Boolean(
          regionFilter &&
            (props?.region_code === regionFilter || props?.territory_code === regionFilter)
        );
        const dimmedOutsideRegion = Boolean(regionFilter && !matchesRegion && !isSelected);
        const fillColor = getChoroplethColor(
          choroplethTheme,
          props?.population_total,
          props?.electricity_access_pct,
          props?.territory_code || props?.shapeName
        );
        return {
          color: isSelected ? '#f59e0b' : matchesRegion ? '#ffffff' : '#1e3a2f',
          weight: isSelected ? 3.0 : matchesRegion ? 1.8 : boundaryLevel === 'adm1' ? 1.5 : 0.9,
          opacity: dimmedOutsideRegion ? 0.32 : isSelected || matchesRegion ? 0.96 : 0.78,
          fillColor,
          fillOpacity: dimmedOutsideRegion
            ? 0.12
            : isSelected
              ? 0.65
              : matchesRegion
                ? 0.54
                : choroplethTheme === 'zones'
                  ? 0.46
                  : 0.34
        };
      },
      onEachFeature: (feature, featureLayer) => {
        const props = feature.properties as GeoFeatureCollection['features'][number]['properties'];
        const name = props.territory_name || props.shapeName || 'Territoire';
        const popLabel = props.population_total
          ? `${Number(props.population_total).toLocaleString('fr-FR')} hab. (2022)`
          : 'Donnée non disponible';
        const elecLabel =
          props.electricity_access_pct !== null && props.electricity_access_pct !== undefined
            ? `~${props.electricity_access_pct}%`
            : 'Échelle régionale uniquement';
        const zoneColor = getZoneColorMeta(props.territory_code || props.shapeName);

        featureLayer.bindTooltip(
          `<div style="font-size:12px;line-height:1.4;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${zoneColor.hex};"></span>
              <strong>${name}</strong>
            </div>
            <span>Population : ${popLabel}</span><br/>
            <span>Électricité : ${elecLabel}</span><br/>
            <span style="color:#047857;font-size:11px;">Zone ${zoneColor.labelFr} · Cliquez pour zoomer</span>
          </div>`,
          { sticky: true }
        );

        featureLayer.on('click', () => {
          if ('getBounds' in featureLayer && typeof featureLayer.getBounds === 'function') {
            map.fitBounds(featureLayer.getBounds(), { padding: [36, 36], maxZoom: 11 });
          }
          if (props.territory_code) {
            onSelectRef.current(props.territory_code);
          }
        });
      }
    });

    layer.addTo(map);
    geoLayerRef.current = layer;
  }, [geojson, boundaryLevel, choroplethTheme, selectedTerritoryCode, regionFilter]);

  // Update clustered place markers
  useEffect(() => {
    const cluster = clusterLayerRef.current;
    if (!cluster) return;
    cluster.clearLayers();

    for (const p of places) {
      const color = getCategoryColor(p.category);
      const marker = L.circleMarker([p.lat, p.lng], {
        radius: p.category === 'chef_lieu' ? 7 : 6,
        color: '#ffffff',
        weight: 2,
        fillColor: color,
        fillOpacity: 0.95
      });

      marker.bindPopup(
        `<div style="min-width:190px;font-size:12px;line-height:1.45;">
          <div style="font-weight:700;font-size:13px;color:#0f172a;margin-bottom:2px;">${p.name}</div>
          <div style="color:#475569;margin-bottom:4px;">${p.subcategory} · ${p.region_name}</div>
          <div style="color:#64748b;font-size:11px;">Statut : ${p.operational_status}</div>
          <div style="color:#64748b;font-size:11px;margin-top:2px;">Source : ${p.source_name || p.status_source}</div>
        </div>`
      );

      marker.on('click', () => {
        mapRef.current?.flyTo([p.lat, p.lng], Math.max(mapRef.current.getZoom(), 11), { duration: 0.45 });
        onSelectRef.current(p.territory_code);
      });

      cluster.addLayer(marker);
    }
  }, [places]);

  const pendingFocusFitRef = useRef(false);

  // Mark pending bounds fit whenever a new focusCoords request arrives
  useEffect(() => {
    if (focusCoords) {
      pendingFocusFitRef.current = true;
    }
  }, [focusCoords]);

  // Focus & fitBounds tightly onto the requested region or territory polygons
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !focusCoords || !pendingFocusFitRef.current || !map.getPane('mapPane')) return;
    map.whenReady(() => {
      const geoLayer = geoLayerRef.current;
      if (geoLayer && (regionFilter || selectedTerritoryCode)) {
        const bounds = L.latLngBounds([]);
        let matchedCount = 0;
        geoLayer.eachLayer((subLayer) => {
          const feat = (subLayer as L.GeoJSON & { feature?: { properties?: GeoFeatureCollection['features'][number]['properties'] } }).feature;
          const props = feat?.properties;
          const match =
            (regionFilter && (props?.region_code === regionFilter || props?.territory_code === regionFilter)) ||
            (!regionFilter && selectedTerritoryCode && props?.territory_code === selectedTerritoryCode);
          if (match && 'getBounds' in subLayer && typeof (subLayer as L.Polygon).getBounds === 'function') {
            bounds.extend((subLayer as L.Polygon).getBounds());
            matchedCount += 1;
          }
        });
        if (bounds.isValid() && matchedCount > 0) {
          // If boundaryLevel is adm2 and regionFilter is active, wait until adm2 features (multiple prefectures, or GOL) are loaded
          const waitingForAdm2 = boundaryLevel === 'adm2' && regionFilter && regionFilter !== 'REG-GL' && matchedCount === 1;
          map.fitBounds(bounds, {
            padding: [38, 38],
            maxZoom: selectedTerritoryCode && !regionFilter ? 11 : 10,
            animate: true
          });
          if (!waitingForAdm2) {
            pendingFocusFitRef.current = false;
          }
          return;
        }
      }
      map.flyTo([focusCoords.lat, focusCoords.lng], focusCoords.zoom ?? 10, { duration: 0.65 });
    });
  }, [focusCoords, geojson, boundaryLevel, regionFilter, selectedTerritoryCode]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !zoomDeltaRequest || !map.getPane('mapPane')) return;
    map.whenReady(() => {
      const nextZoom = Math.min(Math.max(map.getZoom() + zoomDeltaRequest.delta, 6), 17);
      map.setZoom(nextZoom);
    });
  }, [zoomDeltaRequest]);

  const handleResetView = () => {
    const map = mapRef.current;
    if (!map || !map.getPane('mapPane')) return;
    map.flyTo(TOGO_CENTER, TOGO_INITIAL_ZOOM, { duration: 0.5 });
  };

  const zoneLegendItems = (geojson?.features || [])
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

  return (
    <div className="relative flex-1 w-full h-[540px] lg:h-full min-h-[540px]">
      <div ref={containerRef} className="h-full w-full min-h-[540px]" aria-label="Carte interactive du Togo" />

      {/* Reset Togo framing button */}
      <button
        type="button"
        onClick={handleResetView}
        className="absolute right-3 top-3 z-[400] inline-flex items-center gap-1.5 rounded-lg border border-emerald-900/20 bg-white/95 px-3 py-1.5 text-xs font-semibold text-emerald-950 shadow-sm backdrop-blur transition-colors hover:bg-emerald-50 dark:border-emerald-500/30 dark:bg-[#071f16]/95 dark:text-emerald-50 dark:hover:bg-emerald-900"
      >
        <RotateCcw className="h-3.5 w-3.5 text-amber-500" />
        <span>Recentrer sur le Togo</span>
      </button>

      {/* Clean floating legend */}
      <div className="absolute bottom-6 left-3 z-[400] rounded-lg border border-emerald-900/15 bg-white/95 p-3 text-[11px] text-emerald-950 shadow-sm backdrop-blur dark:border-emerald-500/25 dark:bg-[#092118]/92 dark:text-emerald-100 max-w-[270px]">
        <div className="font-semibold text-emerald-950 dark:text-white mb-1.5">
          {choroplethTheme === 'zones'
            ? 'Zones territoriales (couleurs distinctes)'
            : choroplethTheme === 'energie'
              ? 'Accès à l’électricité (2024)'
              : 'Population RGPH-5 (2022)'}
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
        <div className="mt-2 pt-1.5 border-t border-emerald-900/15 dark:border-emerald-500/20 flex flex-wrap gap-x-2.5 gap-y-1 text-[10px]">
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#047857]" /> Chef-lieu</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#dc2626]" /> Santé</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#1d4ed8]" /> Éducation</span>
          <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-[#d97706]" /> Marché</span>
        </div>
      </div>
    </div>
  );
}
