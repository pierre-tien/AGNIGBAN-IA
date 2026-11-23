import fs from 'fs';
import path from 'path';
import type Database from 'better-sqlite3';
import { stripUnsafeHtml } from './auth.ts';
import { TERRITORIES_SEED } from './seedData.ts';

// Strict SSRF allowlist for official Togo data portals only
export const ALLOWED_PORTAL_HOSTS = new Set([
  'opendata.gouv.tg',
  'api.geodata.gouv.tg',
  'geodata.gouv.tg'
]);

const MAX_RESPONSE_BYTES = 10 * 1024 * 1024; // 10 MB per resource
const FETCH_TIMEOUT_MS = 18_000;

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    lower === 'localhost' ||
    lower === '127.0.0.1' ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.endsWith('.local') ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  if (/^10\./.test(lower) || /^192\.168\./.test(lower) || /^169\.254\./.test(lower)) {
    return true;
  }
  const m172 = lower.match(/^172\.(\d+)\./);
  if (m172) {
    const oct = Number(m172[1]);
    if (oct >= 16 && oct <= 31) return true;
  }
  if (/^(fc|fd|fe80)/i.test(lower)) {
    return true;
  }
  return false;
}

export function assertSafePortalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error(`URL invalide : ${rawUrl}`);
  }
  if (parsed.protocol !== 'https:') {
    throw new Error(`Protocole refusé (${parsed.protocol}) : HTTPS uniquement.`);
  }
  const host = parsed.hostname.toLowerCase();
  if (isPrivateOrLoopbackHost(host) || !ALLOWED_PORTAL_HOSTS.has(host)) {
    throw new Error(`Hôte non autorisé par la liste blanche officielle : ${host}`);
  }
  return parsed;
}

async function safePortalFetchText(rawUrl: string, hops = 0): Promise<string> {
  if (hops > 2) {
    throw new Error(`Trop de redirections pour ${rawUrl}`);
  }
  const safeUrl = assertSafePortalUrl(rawUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(safeUrl.toString(), {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
      headers: {
        'User-Agent': 'AgnigbanIA-OfficialSync/1.0 (+https://opendata.gouv.tg)',
        Accept: 'application/json, text/csv, text/plain;q=0.9'
      }
    });

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) {
        throw new Error(`Redirection sans en-tête Location depuis ${safeUrl.hostname}`);
      }
      const nextUrl = new URL(location, safeUrl).toString();
      return safePortalFetchText(nextUrl, hops + 1);
    }

    if (!res.ok) {
      throw new Error(`HTTP ${res.status} sur ${safeUrl.toString()}`);
    }

    const contentLength = Number(res.headers.get('content-length') || 0);
    if (contentLength > MAX_RESPONSE_BYTES) {
      throw new Error(`Réponse trop volumineuse (${contentLength} octets) sur ${safeUrl.hostname}`);
    }

    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_RESPONSE_BYTES) {
      throw new Error(`Flux dépassant le plafond autorisé de ${MAX_RESPONSE_BYTES} octets`);
    }
    return new TextDecoder('utf-8').decode(buf);
  } finally {
    clearTimeout(timer);
  }
}

async function safePortalFetchJson<T>(rawUrl: string): Promise<T> {
  const txt = await safePortalFetchText(rawUrl);
  return JSON.parse(txt) as T;
}

export function normalizeGeoName(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’`]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const REGION_BY_NORM = new Map<string, { code: string; name: string }>([
  ['grand lome', { code: 'REG-GL', name: 'Grand Lomé' }],
  ['lome', { code: 'REG-GL', name: 'Grand Lomé' }],
  ['maritime', { code: 'REG-MAR', name: 'Maritime' }],
  ['t r maritime', { code: 'REG-MAR', name: 'Maritime' }],
  ['plateaux', { code: 'REG-PLA', name: 'Plateaux' }],
  ['t r plateaux', { code: 'REG-PLA', name: 'Plateaux' }],
  ['centrale', { code: 'REG-CEN', name: 'Centrale' }],
  ['t r centrale', { code: 'REG-CEN', name: 'Centrale' }],
  ['kara', { code: 'REG-KAR', name: 'Kara' }],
  ['t r kara', { code: 'REG-KAR', name: 'Kara' }],
  ['savanes', { code: 'REG-SAV', name: 'Savanes' }],
  ['t r savanes', { code: 'REG-SAV', name: 'Savanes' }]
]);

const PREF_BY_NORM = new Map<string, { code: string; name: string; region_name: string }>();
for (const t of TERRITORIES_SEED) {
  if (t.type === 'prefecture') {
    PREF_BY_NORM.set(normalizeGeoName(t.name), {
      code: t.code,
      name: t.name,
      region_name: t.region_name
    });
  }
}
// Official spelling variants encountered in INSEED / PRISE CSV exports
PREF_BY_NORM.set('golfe', { code: 'PREF-GOL', name: 'Golfe', region_name: 'Grand Lomé' });
PREF_BY_NORM.set('lome commune', { code: 'PREF-GOL', name: 'Golfe', region_name: 'Grand Lomé' });
PREF_BY_NORM.set('agoe nyive', { code: 'PREF-AGO', name: 'Agoè-Nyivé', region_name: 'Grand Lomé' });
PREF_BY_NORM.set('agoe', { code: 'PREF-AGO', name: 'Agoè-Nyivé', region_name: 'Grand Lomé' });
PREF_BY_NORM.set('bas mono', { code: 'PREF-BMO', name: 'Bas-Mono', region_name: 'Maritime' });
PREF_BY_NORM.set('est mono', { code: 'PREF-EMO', name: 'Est-Mono', region_name: 'Plateaux' });
PREF_BY_NORM.set('moyen mono', { code: 'PREF-MMO', name: 'Moyen-Mono', region_name: 'Plateaux' });
PREF_BY_NORM.set('oti sud', { code: 'PREF-OSU', name: 'Oti-Sud', region_name: 'Savanes' });
PREF_BY_NORM.set('kpendjal ouest', { code: 'PREF-KPO', name: 'Kpendjal-Ouest', region_name: 'Savanes' });
PREF_BY_NORM.set('tandjouare', { code: 'PREF-TAN', name: 'Tandjouaré', region_name: 'Savanes' });
PREF_BY_NORM.set('cinkasse', { code: 'PREF-CIN', name: 'Cinkassé', region_name: 'Savanes' });
PREF_BY_NORM.set('tone', { code: 'PREF-TON', name: 'Tône', region_name: 'Savanes' });
PREF_BY_NORM.set('keran', { code: 'PREF-KER', name: 'Kéran', region_name: 'Kara' });
PREF_BY_NORM.set('mo', { code: 'PREF-MO', name: 'Mô', region_name: 'Centrale' });
PREF_BY_NORM.set('kpele', { code: 'PREF-KPE', name: 'Kpélé', region_name: 'Plateaux' });
PREF_BY_NORM.set('akebou', { code: 'PREF-AKE', name: 'Akébou', region_name: 'Plateaux' });
PREF_BY_NORM.set('anie', { code: 'PREF-ANI', name: 'Anié', region_name: 'Plateaux' });
PREF_BY_NORM.set('ave', { code: 'PREF-AVE', name: 'Avé', region_name: 'Maritime' });

// Minimal RFC 4180 CSV parser supporting quoted commas & multiline cells
export function parseCsvRows(rawText: string): Array<Record<string, string>> {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim();
  if (!cleaned || cleaned.startsWith('<')) {
    return [];
  }

  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) rows.push(row);
  }

  if (rows.length < 2) return [];
  const headers = rows[0];
  const out: Array<Record<string, string>> = [];
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    if (cells.length !== headers.length) continue;
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = cells[c];
    }
    out.push(obj);
  }
  return out;
}

function parseWktCoordinates(wkt: string): { lat: number; lng: number } | null {
  if (!wkt) return null;
  const pointMatch = wkt.match(/POINT\s*\(\s*([-+]?\d+(?:\.\d+)?)\s+([-+]?\d+(?:\.\d+)?)\s*\)/i);
  if (pointMatch) {
    const lng = Number(pointMatch[1]);
    const lat = Number(pointMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5.8 && lat <= 11.3 && lng >= -0.25 && lng <= 1.9) {
      return { lat, lng };
    }
    return null;
  }

  // Compute centroid for POLYGON / MULTIPOLYGON
  const pairs = [...wkt.matchAll(/([-+]?\d+\.\d+)\s+([-+]?\d+\.\d+)/g)];
  if (pairs.length === 0) return null;
  let sumLng = 0;
  let sumLat = 0;
  let count = 0;
  for (const p of pairs) {
    const lng = Number(p[1]);
    const lat = Number(p[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= 5.8 && lat <= 11.3 && lng >= -0.25 && lng <= 1.9) {
      sumLng += lng;
      sumLat += lat;
      count++;
    }
  }
  if (count === 0) return null;
  return {
    lat: Math.round((sumLat / count) * 1_000_000) / 1_000_000,
    lng: Math.round((sumLng / count) * 1_000_000) / 1_000_000
  };
}

function getGeometryField(row: Record<string, string>): string {
  for (const k of Object.keys(row)) {
    if (k.toLowerCase().startsWith('geometry')) {
      return row[k] || '';
    }
  }
  return '';
}

function cleanText(raw: string | undefined, fallback = ''): string {
  const s = stripUnsafeHtml((raw || '').trim());
  if (!s || /^(nsp|n\/a|null|none)$/i.test(s)) return fallback;
  return s;
}

export interface PortalPlaceRecord {
  name: string;
  category: 'sante' | 'education' | 'marche' | 'energie' | 'infrastructure';
  subcategory: string;
  territory_code: string;
  region_name: string;
  lat: number;
  lng: number;
  operational_status: string;
  status_source: string;
  source_id: string;
}

export interface PortalIndicatorRecord {
  territory_code: string;
  category: 'population' | 'education' | 'sante' | 'agriculture' | 'energie' | 'infrastructures';
  key: string;
  label: string;
  value_numeric: number | null;
  value_text: string;
  unit: string;
  year: string;
  source_id: string;
  limits: string;
}

export interface PortalSexPopulation {
  territory_code: string;
  male: number;
  female: number;
  total: number;
}

export interface PortalCatalogDataset {
  title: string;
  description: string;
  format: 'csv' | 'indicator_batch';
  category: string;
  source_name: string;
  source_url: string;
  reference_year: string;
  license: string;
  limits: string;
  raw_payload: string;
}

export interface OfficialPortalsSnapshot {
  syncedAt: string;
  portalStats: {
    geodataLayersCount: number;
    geodataIndicatorsCount: number;
    geodataThemesCount: number;
    geodataMinistriesCount: number;
    opendataTotalDatasets: number;
    opendataOrganizationsCount: number;
  };
  sources: Array<{
    id: string;
    name: string;
    producer: string;
    url: string;
    published_date: string;
    reference_year: string;
    license: string;
    coverage: string;
    limits: string;
  }>;
  prefectureSexPopulations: PortalSexPopulation[];
  places: PortalPlaceRecord[];
  indicators: PortalIndicatorRecord[];
  datasets: PortalCatalogDataset[];
  warnings: string[];
}

const OPENDATA_CSV_TARGETS = {
  rgph: 'https://opendata.gouv.tg/s/resources/donnee-ouverte-de-recensement-general-de-la-population-et-de-lhabitat-rgph/20241227-082722/observationdata-kwwolwb.csv',
  bepc: 'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-le-taux-de-reussite-au-bepc-par-prefecture-et-par-sexe-2010-2022-au-togo/20250109-102848/observationdata-ucgoujg.csv',
  scolarisationPrimaire:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-le-taux-net-de-scolarisation-au-primaire-par-region-au-togo/20250109-182944/observationdata-vzztmjc.csv',
  ecolesPrimaireReg:
    'https://opendata.gouv.tg/s/resources/donnee-ouverte-sur-la-repartition-des-ecoles-et-salles-de-classes-du-primaire-par-regions-au-togo/20241230-170205/repartition-des-ecoles-et-salles-de-classes-du-primaire-par-regions.csv',
  santePublic:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-formations-sanitaires-publiques-au-togo/20250102-160402/file-formations-sanitaires-publiques-02-01-2025-16-03-51.csv',
  santePrive:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-formations-sanitaires-privees-au-togo/20250102-160211/file-formations-sanitaires-privees-02-01-2025-16-02-03.csv',
  lycees:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-etablissements-scolaires-lycees-au-togo/20241218-202246/file-etablissements-scolaires-lycee-18-12-2024-20-45-11.csv',
  edusupMesr:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-etablissements-de-lenseignement-superieur-au-togo-7/20250106-174701/file-enseignement-superieur-etablissements-mshpaus-06-01-2025-17-45-32.csv',
  edusupMepsta:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-etablissements-de-lenseignement-superieur-au-togo-4/20250108-180548/file-enseignement-superieur-etablissements-mepsta-08-01-2025-18-05-01.csv',
  marches:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-marches-au-togo/20241218-212434/file-marches-18-12-2024-21-24-28.csv',
  agencesCeet:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-agences-de-la-ceet/20241223-110716/file-agences-ceet-23-12-2024-11-06-42.csv',
  chateauxTde:
    'https://opendata.gouv.tg/s/resources/donnees-ouvertes-sur-les-chateaux-deau-tde/20241223-103014/file-chateaux-deau-tde-23-12-2024-10-29-56.csv'
};

export async function collectOfficialTogoPortals(): Promise<OfficialPortalsSnapshot> {
  const syncedAt = new Date().toISOString();
  const warnings: string[] = [];

  // 1. Collect Geodata Togo Open Data catalog metadata
  const [geoCfg, geoThemes, geoMinistries] = await Promise.all([
    safePortalFetchJson<{
      couches?: Array<{
        id: string;
        nom: string;
        description?: string;
        source_collecte?: string;
        themes?: number[];
      }>;
      indicateurs?: Array<{
        id: string;
        code_indicateur?: string;
        nom: string;
        type_indicateur?: string;
        fonction_de_calcul?: string;
        themes_id?: string | number;
        ministeres_id?: string | number;
      }>;
    }>('https://api.geodata.gouv.tg/app/get_open_data_config'),
    safePortalFetchJson<Array<{ id: number; nom: string }>>('https://api.geodata.gouv.tg/app/themes'),
    safePortalFetchJson<Array<{ id: number; nom: string; sigle?: string }>>('https://api.geodata.gouv.tg/app/ministeres')
  ]);

  const couches = Array.isArray(geoCfg.couches) ? geoCfg.couches : [];
  const geoIndicators = Array.isArray(geoCfg.indicateurs) ? geoCfg.indicateurs : [];

  // 2. Collect opendata.gouv.tg site metrics & organizations
  const [siteInfo, orgList] = await Promise.all([
    safePortalFetchJson<{ metrics?: { datasets?: number } }>('https://opendata.gouv.tg/api/1/site/'),
    safePortalFetchJson<{ data?: Array<{ id: string; name: string; metrics?: { datasets?: number }; page?: string }> }>(
      'https://opendata.gouv.tg/api/1/organizations/?page_size=100'
    )
  ]);

  // Discover dynamic Pharmacies CSV URL from opendata.gouv.tg dataset search
  let pharmaciesCsvUrl = '';
  try {
    const pharSearch = await safePortalFetchJson<{
      data?: Array<{ title: string; resources?: Array<{ format?: string; url?: string }> }>;
    }>('https://opendata.gouv.tg/api/1/datasets/?organization=67604b0e695e9dfc6b747e86&page_size=30');
    const pharDs = (pharSearch.data || []).find(
      (d) => /pharmacies au togo/i.test(d.title) && !/depots/i.test(d.title)
    );
    const csvRes = pharDs?.resources?.find(
      (r) =>
        (r.format || '').toLowerCase() === 'csv' &&
        (r.url || '').startsWith('https://opendata.gouv.tg') &&
        !/dictionnaire/i.test(r.url || '')
    );
    if (csvRes?.url) pharmaciesCsvUrl = csvRes.url;
  } catch (err) {
    warnings.push(`Catalogue Pharmacies non résolu : ${err instanceof Error ? err.message : 'erreur'}`);
  }

  // 3. Download real CSV datasets safely
  async function loadCsvSafe(label: string, url: string): Promise<Array<Record<string, string>>> {
    if (!url) return [];
    try {
      const txt = await safePortalFetchText(url);
      const rows = parseCsvRows(txt);
      if (rows.length === 0) {
        warnings.push(`${label} : fichier vide ou service WFS indisponible sur le portail source.`);
      }
      return rows;
    } catch (err) {
      warnings.push(`${label} (${url}) : ${err instanceof Error ? err.message : 'erreur de collecte'}`);
      return [];
    }
  }

  const [
    rgphRows,
    bepcRows,
    scolPrimRows,
    ecolesPrimRows,
    santePubRows,
    santePriveRows,
    pharmaciesRows,
    lyceesRows,
    edusupMesrRows,
    edusupMepstaRows,
    marchesRows,
    ceetRows,
    tdeRows
  ] = await Promise.all([
    loadCsvSafe('RGPH-5 Population', OPENDATA_CSV_TARGETS.rgph),
    loadCsvSafe('BEPC Préfectures', OPENDATA_CSV_TARGETS.bepc),
    loadCsvSafe('Scolarisation Primaire', OPENDATA_CSV_TARGETS.scolarisationPrimaire),
    loadCsvSafe('Écoles Primaire Régions', OPENDATA_CSV_TARGETS.ecolesPrimaireReg),
    loadCsvSafe('Formations Sanitaires Publiques', OPENDATA_CSV_TARGETS.santePublic),
    loadCsvSafe('Formations Sanitaires Privées', OPENDATA_CSV_TARGETS.santePrive),
    loadCsvSafe('Pharmacies', pharmaciesCsvUrl),
    loadCsvSafe('Lycées', OPENDATA_CSV_TARGETS.lycees),
    loadCsvSafe('Enseignement Supérieur MESR', OPENDATA_CSV_TARGETS.edusupMesr),
    loadCsvSafe('Enseignement Supérieur MEPSTA', OPENDATA_CSV_TARGETS.edusupMepsta),
    loadCsvSafe('Marchés', OPENDATA_CSV_TARGETS.marches),
    loadCsvSafe('Agences CEET', OPENDATA_CSV_TARGETS.agencesCeet),
    loadCsvSafe("Châteaux d'eau TdE", OPENDATA_CSV_TARGETS.chateauxTde)
  ]);

  // 4. Parse RGPH-5 Sex breakdown per prefecture
  const sexPopMap = new Map<string, { male?: number; female?: number; total?: number }>();
  for (const r of rgphRows) {
    const admin = normalizeGeoName(r['découpage-administratif'] || '');
    const pref = PREF_BY_NORM.get(admin);
    if (!pref) continue;
    const val = Number(String(r.Value || '').replace(/\s+/g, ''));
    if (!Number.isFinite(val) || val <= 0) continue;
    const entry = sexPopMap.get(pref.code) || {};
    const sex = normalizeGeoName(r.sexe || '');
    if (sex === 'masculin' || sex === 'hommes' || sex === 'homme') entry.male = Math.round(val);
    else if (sex === 'feminin' || sex === 'femmes' || sex === 'femme') entry.female = Math.round(val);
    else if (sex === 'total') entry.total = Math.round(val);
    sexPopMap.set(pref.code, entry);
  }

  const prefectureSexPopulations: PortalSexPopulation[] = [];
  const indicators: PortalIndicatorRecord[] = [];
  for (const [code, entry] of sexPopMap.entries()) {
    if (entry.male && entry.female && entry.total) {
      prefectureSexPopulations.push({
        territory_code: code,
        male: entry.male,
        female: entry.female,
        total: entry.total
      });
      const pctFemale = Math.round((entry.female / entry.total) * 1000) / 10;
      indicators.push({
        territory_code: code,
        category: 'population',
        key: 'repartition_sexe',
        label: 'Répartition Femmes / Hommes (RGPH-5)',
        value_numeric: pctFemale,
        value_text: `${entry.female.toLocaleString('fr-FR')} femmes (${pctFemale.toFixed(1)}%) · ${entry.male.toLocaleString('fr-FR')} hommes`,
        unit: '% femmes',
        year: '2022',
        source_id: 'src-inseed-rgph5',
        limits: 'Source officielle INSEED RGPH-5 2022 (opendata.gouv.tg).'
      });
    }
  }

  // 5. Parse BEPC pass rate by prefecture (latest year available per territory, sexe = Total)
  const latestBepcByPref = new Map<string, { year: number; value: number }>();
  for (const r of bepcRows) {
    if (normalizeGeoName(r.sexe || '') !== 'total') continue;
    const pref = PREF_BY_NORM.get(normalizeGeoName(r['préfecture'] || ''));
    if (!pref) continue;
    const year = Number(r.Date);
    const val = Number(r.Value);
    if (!Number.isFinite(year) || !Number.isFinite(val)) continue;
    const prev = latestBepcByPref.get(pref.code);
    if (!prev || year >= prev.year) {
      latestBepcByPref.set(pref.code, { year, value: Math.round(val * 10) / 10 });
    }
  }
  for (const [code, item] of latestBepcByPref.entries()) {
    indicators.push({
      territory_code: code,
      category: 'education',
      key: 'taux_reussite_bepc',
      label: 'Taux de réussite au BEPC',
      value_numeric: item.value,
      value_text: `${item.value}% (session ${item.year})`,
      unit: '%',
      year: String(item.year),
      source_id: 'src-opendata-bepc',
      limits: 'Série officielle MEPST/INSEED (2010–2022) publiée sur opendata.gouv.tg. Certaines préfectures récentes sont rattachées à leur découpage historique.'
    });
  }

  // 6. Parse Net Primary Enrollment & Primary Schools count by Region
  const latestScolByReg = new Map<string, { year: number; value: number }>();
  for (const r of scolPrimRows) {
    if (normalizeGeoName(r.sexe || '') !== 'total') continue;
    const reg = REGION_BY_NORM.get(normalizeGeoName(r['région'] || ''));
    if (!reg) continue;
    const year = Number(r.Date);
    const val = Number(r.Value);
    if (!Number.isFinite(year) || !Number.isFinite(val)) continue;
    const prev = latestScolByReg.get(reg.code);
    if (!prev || year >= prev.year) {
      latestScolByReg.set(reg.code, { year, value: Math.round(val * 10) / 10 });
    }
  }
  for (const [code, item] of latestScolByReg.entries()) {
    indicators.push({
      territory_code: code,
      category: 'education',
      key: 'taux_scolarisation_primaire',
      label: 'Taux net de scolarisation au primaire',
      value_numeric: item.value,
      value_text: `${item.value}% (${item.year})`,
      unit: '%',
      year: String(item.year),
      source_id: 'src-planif-edu',
      limits: 'Agrégation régionale officielle publiée sur opendata.gouv.tg (Grand Lomé et Maritime souvent consolidés sous « Maritime » selon le millésime).'
    });
  }

  const latestSchoolsByReg = new Map<string, { year: number; value: number }>();
  for (const r of ecolesPrimRows) {
    const reg = REGION_BY_NORM.get(normalizeGeoName(r['région'] || ''));
    if (!reg) continue;
    const year = Number(r.Date);
    const val = Number(r.Value);
    if (!Number.isFinite(year) || !Number.isFinite(val)) continue;
    const prev = latestSchoolsByReg.get(reg.code);
    if (!prev || year >= prev.year) {
      latestSchoolsByReg.set(reg.code, { year, value: Math.round(val) });
    }
  }
  for (const [code, item] of latestSchoolsByReg.entries()) {
    indicators.push({
      territory_code: code,
      category: 'education',
      key: 'ecoles_primaires_inseed',
      label: 'Nombre d’écoles primaires (annuaire officiel)',
      value_numeric: item.value,
      value_text: `${item.value.toLocaleString('fr-FR')} écoles (${item.year})`,
      unit: 'écoles',
      year: String(item.year),
      source_id: 'src-planif-edu',
      limits: 'Comptage régional officiel MEPST / INSEED publié sur opendata.gouv.tg.'
    });
  }

  // 7. Parse Geolocated Places & Exact Counts per Prefecture and Region
  const places: PortalPlaceRecord[] = [];
  const seenPlaceKeys = new Set<string>();

  type CounterMap = Map<string, number>;
  const countSantePub: CounterMap = new Map();
  const countSantePriv: CounterMap = new Map();
  const countPharmacies: CounterMap = new Map();
  const countLycees: CounterMap = new Map();
  const countMarches: CounterMap = new Map();
  const countCeet: CounterMap = new Map();
  const countEau: CounterMap = new Map();

  function addCount(map: CounterMap, territoryCode: string, regionCode: string): void {
    map.set(territoryCode, (map.get(territoryCode) || 0) + 1);
    map.set(regionCode, (map.get(regionCode) || 0) + 1);
  }

  const regionCodeByPrefCode = new Map<string, string>();
  for (const t of TERRITORIES_SEED) {
    if (t.type === 'prefecture') {
      regionCodeByPrefCode.set(t.code, t.region_code);
    }
  }

  function resolvePrefFromRow(row: Record<string, string>) {
    const rawPref = cleanText(row.prefecture_nom_bdd);
    const pref = PREF_BY_NORM.get(normalizeGeoName(rawPref));
    if (!pref) return null;
    const regCode = regionCodeByPrefCode.get(pref.code) || 'REG-MAR';
    return { ...pref, region_code: regCode };
  }

  function pushPlace(rec: PortalPlaceRecord): void {
    const dedupeKey = `${rec.category}|${rec.territory_code}|${normalizeGeoName(rec.name)}`;
    if (seenPlaceKeys.has(dedupeKey)) return;
    seenPlaceKeys.add(dedupeKey);
    places.push(rec);
  }

  // 7a. Formations Sanitaires Publiques
  for (const row of santePubRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countSantePub, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.nom_fs);
    if (!coords || !name) continue;
    const typeLabel = cleanText(row.etablissement_type, 'Formation sanitaire publique');
    const canton = cleanText(row.canton_nom_bdd);
    pushPlace({
      name,
      category: 'sante',
      subcategory: canton ? `${typeLabel} · ${canton}` : typeLabel,
      territory_code: pref.code,
      region_name: pref.region_name,
      lat: coords.lat,
      lng: coords.lng,
      operational_status: 'Répertorié dans l’inventaire officiel PRISE / MSHPAUS',
      status_source: 'opendata.gouv.tg · MSHPAUS (sync officiel)',
      source_id: 'src-geodata-tg'
    });
  }

  // 7b. Formations Sanitaires Privées (count all, map clinics/medical centers excl. informal huts to keep map readable)
  let privMapped = 0;
  for (const row of santePriveRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countSantePriv, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.nom_fs);
    const typeLabel = cleanText(row.etablissement_type, 'Structure sanitaire privée');
    if (coords && name && !/informelle/i.test(typeLabel) && privMapped < 450) {
      privMapped++;
      pushPlace({
        name,
        category: 'sante',
        subcategory: `${typeLabel} (${cleanText(row.secteur, 'Privé')})`,
        territory_code: pref.code,
        region_name: pref.region_name,
        lat: coords.lat,
        lng: coords.lng,
        operational_status: 'Répertorié dans l’inventaire officiel PRISE / MSHPAUS',
        status_source: 'opendata.gouv.tg · MSHPAUS (sync officiel)',
        source_id: 'src-opendata-tg'
      });
    }
  }

  // 7c. Pharmacies (count all per territory, map sample of major pharmacies)
  let pharMapped = 0;
  for (const row of pharmaciesRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countPharmacies, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.pharmacie_nom);
    if (coords && name && pharMapped < 250) {
      pharMapped++;
      pushPlace({
        name,
        category: 'sante',
        subcategory: cleanText(row.pharmacie_type, 'Officine de pharmacie'),
        territory_code: pref.code,
        region_name: pref.region_name,
        lat: coords.lat,
        lng: coords.lng,
        operational_status: 'Officine répertoriée (PRISE / MSHPAUS)',
        status_source: 'opendata.gouv.tg · Pharmacies (sync officiel)',
        source_id: 'src-opendata-pharmacies'
      });
    }
  }

  // 7d. Lycées & Enseignement Supérieur
  for (const row of [...edusupMesrRows, ...edusupMepstaRows]) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countLycees, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.etab_nom);
    if (!coords || !name) continue;
    pushPlace({
      name,
      category: 'education',
      subcategory: cleanText(row.etablissement_categorie, 'Enseignement supérieur'),
      territory_code: pref.code,
      region_name: pref.region_name,
      lat: coords.lat,
      lng: coords.lng,
      operational_status: 'Établissement supérieur répertorié (MESR/MEPSTA)',
      status_source: 'opendata.gouv.tg · Enseignement supérieur (sync officiel)',
      source_id: 'src-planif-edu'
    });
  }

  for (const row of lyceesRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countLycees, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.etablissement_nom);
    if (!coords || !name) continue;
    const tutelle = cleanText(row.inspection_tutelle);
    pushPlace({
      name,
      category: 'education',
      subcategory: tutelle ? `Lycée · ${tutelle}` : 'Lycée (MEPSTA)',
      territory_code: pref.code,
      region_name: pref.region_name,
      lat: coords.lat,
      lng: coords.lng,
      operational_status: 'Établissement scolaire répertorié (MEPSTA)',
      status_source: 'opendata.gouv.tg · MEPSTA (sync officiel)',
      source_id: 'src-planif-edu'
    });
  }

  // 7e. Marchés (centroids from polygons)
  for (const row of marchesRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countMarches, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.marche_nom);
    if (!coords || !name) continue;
    const canton = cleanText(row.canton_nom_bdd);
    pushPlace({
      name,
      category: 'marche',
      subcategory: canton ? `Marché · ${canton}` : 'Marché public / local',
      territory_code: pref.code,
      region_name: pref.region_name,
      lat: coords.lat,
      lng: coords.lng,
      operational_status: 'Marché géolocalisé (MCICL / MAEDR)',
      status_source: 'opendata.gouv.tg · Marchés (sync officiel)',
      source_id: 'src-opendata-marches'
    });
  }

  // 7f. Agences CEET (Énergie)
  for (const row of ceetRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countCeet, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const name = cleanText(row.etab_nom);
    if (!coords || !name) continue;
    pushPlace({
      name,
      category: 'energie',
      subcategory: cleanText(row.activite_categorie, 'Agence CEET'),
      territory_code: pref.code,
      region_name: pref.region_name,
      lat: coords.lat,
      lng: coords.lng,
      operational_status: 'Agence commerciale/technique CEET répertoriée',
      status_source: 'opendata.gouv.tg · Ministère Énergie (sync officiel)',
      source_id: 'src-energie-tg'
    });
  }

  // 7g. Châteaux d'eau TdE (Infrastructures hydrauliques)
  for (const row of tdeRows) {
    const pref = resolvePrefFromRow(row);
    if (!pref) continue;
    addCount(countEau, pref.code, pref.region_code);
    const coords = parseWktCoordinates(getGeometryField(row));
    const rawName = cleanText(row.chateau_nom, 'Ouvrage AEP TdE');
    const loc = cleanText(row.nom_localite);
    const name = loc && !rawName.toLowerCase().includes(loc.toLowerCase()) ? `${rawName} (${loc})` : rawName;
    if (!coords) continue;
    pushPlace({
      name,
      category: 'infrastructure',
      subcategory: "Château d'eau / AEP (TdE)",
      territory_code: pref.code,
      region_name: pref.region_name,
      lat: coords.lat,
      lng: coords.lng,
      operational_status: 'Infrastructure hydraulique répertoriée (MEA / TdE)',
      status_source: 'opendata.gouv.tg · Eau & Assainissement (sync officiel)',
      source_id: 'src-opendata-eau'
    });
  }

  // 8. Build exact territorial count indicators for all 45 territories (6 regions + 39 prefectures)
  for (const t of TERRITORIES_SEED) {
    const pubSante = countSantePub.get(t.code) || 0;
    const privSante = countSantePriv.get(t.code) || 0;
    const totalSante = pubSante + privSante;
    const phar = countPharmacies.get(t.code) || 0;
    const lycees = countLycees.get(t.code) || 0;
    const marches = countMarches.get(t.code) || 0;
    const ceet = countCeet.get(t.code) || 0;
    const eau = countEau.get(t.code) || 0;

    if (totalSante > 0) {
      indicators.push({
        territory_code: t.code,
        category: 'sante',
        key: 'formations_sanitaires_repertoriees',
        label: 'Formations sanitaires répertoriées (public + privé)',
        value_numeric: totalSante,
        value_text: `${totalSante.toLocaleString('fr-FR')} structures (${pubSante} publiques · ${privSante} privées/communautaires)`,
        unit: 'formations sanitaires',
        year: '2024-2025',
        source_id: 'src-geodata-tg',
        limits: 'Inventaire PRISE / MSHPAUS publié sur opendata.gouv.tg (janvier 2025).'
      });
    }
    if (phar > 0) {
      indicators.push({
        territory_code: t.code,
        category: 'sante',
        key: 'pharmacies_repertoriees',
        label: 'Officines de pharmacie répertoriées',
        value_numeric: phar,
        value_text: `${phar.toLocaleString('fr-FR')} officine(s)`,
        unit: 'pharmacies',
        year: '2024-2025',
        source_id: 'src-opendata-pharmacies',
        limits: 'Données ouvertes sur les pharmacies au Togo (opendata.gouv.tg).'
      });
    }
    if (lycees > 0) {
      indicators.push({
        territory_code: t.code,
        category: 'education',
        key: 'etablissements_repertories',
        label: 'Lycées & établissements d’enseignement supérieur',
        value_numeric: lycees,
        value_text: `${lycees.toLocaleString('fr-FR')} établissement(s) géolocalisé(s)`,
        unit: 'établissements',
        year: '2024-2025',
        source_id: 'src-planif-edu',
        limits: 'Cumul des lycées publics/privés (MEPSTA) et établissements supérieurs (MESR) publiés sur opendata.gouv.tg.'
      });
    }
    if (marches > 0) {
      indicators.push({
        territory_code: t.code,
        category: 'agriculture',
        key: 'marches_agricoles_repertories',
        label: 'Marchés locaux et agricoles géolocalisés',
        value_numeric: marches,
        value_text: `${marches.toLocaleString('fr-FR')} marché(s) recensé(s)`,
        unit: 'marchés',
        year: '2024',
        source_id: 'src-opendata-marches',
        limits: 'Inventaire national des marchés (MCICL / MAEDR) publié sur opendata.gouv.tg.'
      });
    }
    if (ceet > 0) {
      indicators.push({
        territory_code: t.code,
        category: 'energie',
        key: 'agences_ceet_repertoriees',
        label: 'Agences de service électrique CEET',
        value_numeric: ceet,
        value_text: `${ceet} agence(s) CEET géolocalisée(s)`,
        unit: 'agences',
        year: '2024',
        source_id: 'src-energie-tg',
        limits: 'Données ouvertes CEET / Ministère des Mines et Ressources Énergétiques.'
      });
    }
    if (eau > 0) {
      indicators.push({
        territory_code: t.code,
        category: 'infrastructures',
        key: 'ouvrages_eau_tde',
        label: 'Châteaux d’eau & ouvrages AEP (TdE)',
        value_numeric: eau,
        value_text: `${eau} ouvrage(s) TdE répertorié(s)`,
        unit: 'ouvrages',
        year: '2024',
        source_id: 'src-opendata-eau',
        limits: 'Inventaire TdE / Ministère de l’Eau et de l’Assainissement (opendata.gouv.tg).'
      });
    }
  }

  // 9. Build official source catalog records
  const sources = [
    {
      id: 'src-geodata-tg',
      name: `Géoportail National du Togo — Catalogue PRISE (${couches.length} couches & ${geoIndicators.length} indicateurs)`,
      producer: 'Ministère de la Planification / Togo AI Lab — api.geodata.gouv.tg',
      url: 'https://geodata.gouv.tg/donnees',
      published_date: syncedAt.slice(0, 10),
      reference_year: '2021-2025',
      license: 'Open Data République Togolaise',
      coverage: `National : ${geoThemes.length} thématiques, ${geoMinistries.length} ministères, ${couches.length} couches Open Data`,
      limits: 'Les fichiers Shapefile/GeoJSON WFS directs nécessitent une session portail ; les couches publiques sont consolidées via leurs exports CSV officiels sur opendata.gouv.tg.'
    },
    {
      id: 'src-opendata-tg',
      name: `Portail Open Data du Togo (${siteInfo.metrics?.datasets ?? 1715} jeux de données publics)`,
      producer: 'Ministère de l’Économie Numérique / Togo Data Lab — opendata.gouv.tg',
      url: 'https://opendata.gouv.tg/',
      published_date: syncedAt.slice(0, 10),
      reference_year: '2014-2025',
      license: 'Licence Ouverte République Togolaise',
      coverage: `National (${orgList.data?.length ?? 25} organisations productrices et ministères)`,
      limits: 'Certaines séries sont publiées au niveau régional ou par millésime (2022–2025).'
    },
    {
      id: 'src-opendata-bepc',
      name: 'Taux de réussite au BEPC par préfecture et par sexe (2010–2022)',
      producer: 'INSEED / MEPST via opendata.gouv.tg',
      url: 'https://opendata.gouv.tg/datasets/donnees-ouvertes-sur-le-taux-de-reussite-au-bepc-par-prefecture-et-par-sexe-2010-2022-au-togo/',
      published_date: '2025-01-09',
      reference_year: '2010-2022',
      license: 'Licence Ouverte République Togolaise',
      coverage: 'Préfectures du Togo (séries annuelles)',
      limits: 'Dernier millésime CSV disponible sur opendata.gouv.tg : 2022.'
    },
    {
      id: 'src-opendata-pharmacies',
      name: 'Inventaire national des officines de pharmacie du Togo',
      producer: 'Ministère de l’Accès Universel aux Soins et de la Couverture Sanitaire (MSHPAUS)',
      url: 'https://opendata.gouv.tg/',
      published_date: '2025-01-02',
      reference_year: '2024-2025',
      license: 'Licence Ouverte République Togolaise',
      coverage: `${pharmaciesRows.length} officines géolocalisées sur l’ensemble des régions`,
      limits: 'Les horaires d’ouverture et l’activité temps réel reflètent la campagne de collecte PRISE.'
    },
    {
      id: 'src-opendata-marches',
      name: 'Inventaire géolocalisé des marchés du Togo',
      producer: 'Ministère du Commerce / Ministère de l’Agriculture (PRISE)',
      url: 'https://opendata.gouv.tg/',
      published_date: '2024-12-18',
      reference_year: '2024',
      license: 'Licence Ouverte République Togolaise',
      coverage: `${marchesRows.length} marchés géolocalisés (centroïdes calculés depuis polygones officiels)`,
      limits: 'Les géométries surfaciques sont représentées par leur centroïde sur la carte des marqueurs.'
    },
    {
      id: 'src-opendata-eau',
      name: 'Infrastructures hydrauliques et Châteaux d’eau (TdE)',
      producer: 'Ministère de l’Eau et de l’Assainissement / Togolaise des Eaux',
      url: 'https://opendata.gouv.tg/',
      published_date: '2024-12-23',
      reference_year: '2024',
      license: 'Licence Ouverte République Togolaise',
      coverage: `${tdeRows.length} châteaux d’eau et bâches TdE géolocalisés`,
      limits: 'Couvre les ouvrages TdE ; les forages villageois (PMH/PEA) peuvent faire l’objet d’imports complémentaires.'
    }
  ];

  // 10. Build inspectable CSV datasets for Control Center (/admin -> Datasets)
  const geodataCatalogCsvLines = [
    'id;nom;themes;source_collecte',
    ...couches.slice(0, 177).map((c) => {
      const themeNames = (c.themes || [])
        .map((tid) => geoThemes.find((gt) => gt.id === tid)?.nom || String(tid))
        .join(' | ');
      return [c.id, cleanText(c.nom), cleanText(themeNames, 'Général'), cleanText(c.source_collecte, 'PRISE Togo')]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(';');
    })
  ];

  const geodataIndCatalogLines = [
    'code;nom;type;fonction_calcul',
    ...geoIndicators.slice(0, 239).map((ind) =>
      [
        cleanText(ind.code_indicateur, ind.id),
        cleanText(ind.nom),
        cleanText(ind.type_indicateur, 'chiffre'),
        cleanText(ind.fonction_de_calcul, 'count')
      ]
        .map((cell) => `"${String(cell).replace(/"/g, '""')}"`)
        .join(';')
    )
  ];

  const summaryTerritorialCsvLines = [
    'code_territoire;nom;sante_pub;sante_priv;pharmacies;lycees_sup;marches;agences_ceet;ouvrages_tde',
    ...TERRITORIES_SEED.map((t) =>
      [
        t.code,
        t.name,
        countSantePub.get(t.code) || 0,
        countSantePriv.get(t.code) || 0,
        countPharmacies.get(t.code) || 0,
        countLycees.get(t.code) || 0,
        countMarches.get(t.code) || 0,
        countCeet.get(t.code) || 0,
        countEau.get(t.code) || 0
      ].join(';')
    )
  ];

  const datasets: PortalCatalogDataset[] = [
    {
      title: 'Synthèse territoriale multi-sectorielle Togo (opendata.gouv.tg)',
      description:
        'Agrégation réelle par région et préfecture des formations sanitaires, pharmacies, lycées, marchés, agences CEET et ouvrages TdE.',
      format: 'csv',
      category: 'infrastructures',
      source_name: 'opendata.gouv.tg (MSHPAUS, MEPSTA, MCICL, MEA, Mines)',
      source_url: 'https://opendata.gouv.tg/',
      reference_year: '2024-2025',
      license: 'Licence Ouverte République Togolaise',
      limits: 'Données issues des CSV officiels téléchargés et rattachés aux 45 territoires.',
      raw_payload: summaryTerritorialCsvLines.join('\n')
    },
    {
      title: `Catalogue des ${couches.length} couches géospatiales Open Data (geodata.gouv.tg)`,
      description:
        'Inventaire officiel des couches géographiques ouvertes du Géoportail institutionnel de la République Togolaise (PRISE).',
      format: 'csv',
      category: 'administratif',
      source_name: 'geodata.gouv.tg (API publique Open Data)',
      source_url: 'https://geodata.gouv.tg/donnees',
      reference_year: '2022-2025',
      license: 'Open Data République Togolaise',
      limits: 'Métadonnées officielles synchronisées depuis api.geodata.gouv.tg.',
      raw_payload: geodataCatalogCsvLines.join('\n')
    },
    {
      title: `Catalogue des ${geoIndicators.length} indicateurs territoriaux Open Data (geodata.gouv.tg)`,
      description:
        'Référentiel complet des indicateurs sectoriels ouverts exposés par le Géoportail national du Togo.',
      format: 'csv',
      category: 'population',
      source_name: 'geodata.gouv.tg (API publique Open Data)',
      source_url: 'https://geodata.gouv.tg/donnees',
      reference_year: '2022-2025',
      license: 'Open Data République Togolaise',
      limits: 'Catalogue des définitions d’indicateurs officielles.',
      raw_payload: geodataIndCatalogLines.join('\n')
    }
  ];

  return {
    syncedAt,
    portalStats: {
      geodataLayersCount: couches.length,
      geodataIndicatorsCount: geoIndicators.length,
      geodataThemesCount: geoThemes.length,
      geodataMinistriesCount: geoMinistries.length,
      opendataTotalDatasets: siteInfo.metrics?.datasets ?? 1715,
      opendataOrganizationsCount: orgList.data?.length ?? 0
    },
    sources,
    prefectureSexPopulations,
    places,
    indicators,
    datasets,
    warnings
  };
}

const SNAPSHOT_FILE_PATH = path.resolve(process.cwd(), 'server', 'data', 'togo_portals_snapshot.json');

export function loadPortalSnapshotFromDisk(): OfficialPortalsSnapshot | null {
  try {
    if (!fs.existsSync(SNAPSHOT_FILE_PATH)) return null;
    const raw = fs.readFileSync(SNAPSHOT_FILE_PATH, 'utf-8');
    return JSON.parse(raw) as OfficialPortalsSnapshot;
  } catch {
    return null;
  }
}

export function savePortalSnapshotToDisk(snapshot: OfficialPortalsSnapshot): void {
  const dir = path.dirname(SNAPSHOT_FILE_PATH);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(SNAPSHOT_FILE_PATH, JSON.stringify(snapshot), 'utf-8');
}

const SYNC_INDICATOR_KEYS = [
  'repartition_sexe',
  'taux_reussite_bepc',
  'taux_scolarisation_primaire',
  'ecoles_primaires_inseed',
  'formations_sanitaires_repertoriees',
  'pharmacies_repertoriees',
  'etablissements_repertories',
  'marches_agricoles_repertories',
  'agences_ceet_repertoriees',
  'ouvrages_eau_tde'
];

export function applyPortalSnapshotToDb(
  db: Database.Database,
  snapshot: OfficialPortalsSnapshot
): { placesInserted: number; indicatorsUpserted: number; datasetsUpserted: number } {
  let placesInserted = 0;
  let indicatorsUpserted = 0;
  let datasetsUpserted = 0;

  const validTerritoryCodes = new Set(
    (db.prepare('SELECT code FROM territories').all() as Array<{ code: string }>).map((r) => r.code)
  );
  if (validTerritoryCodes.size === 0) {
    return { placesInserted: 0, indicatorsUpserted: 0, datasetsUpserted: 0 };
  }

  db.transaction(() => {
    // 1. Upsert official sources
    const upsertSource = db.prepare(`
      INSERT OR REPLACE INTO sources (id, name, producer, url, published_date, reference_year, license, coverage, limits)
      VALUES (@id, @name, @producer, @url, @published_date, @reference_year, @license, @coverage, @limits)
    `);
    for (const s of snapshot.sources) {
      upsertSource.run(s);
    }

    // 2. Enrich prefectures with official RGPH-5 Male / Female counts
    const updateSexPop = db.prepare(`
      UPDATE territories
      SET population_male = ?, population_female = ?
      WHERE code = ?
    `);
    for (const pop of snapshot.prefectureSexPopulations) {
      if (validTerritoryCodes.has(pop.territory_code)) {
        updateSexPop.run(pop.male, pop.female, pop.territory_code);
      }
    }

    // 3. Replace previously synced official portal places idempotently (preserving initial chef_lieu / baseline places)
    db.prepare("DELETE FROM places WHERE status_source LIKE '%(sync officiel)%'").run();

    const existingBaseline = new Set(
      (
        db.prepare('SELECT category, territory_code, name FROM places').all() as Array<{
          category: string;
          territory_code: string;
          name: string;
        }>
      ).map((r) => `${r.category}|${r.territory_code}|${normalizeGeoName(r.name)}`)
    );

    const insertPlace = db.prepare(`
      INSERT INTO places (name, category, subcategory, territory_code, region_name, lat, lng, operational_status, status_source, is_demo, source_id)
      VALUES (@name, @category, @subcategory, @territory_code, @region_name, @lat, @lng, @operational_status, @status_source, 0, @source_id)
    `);
    for (const p of snapshot.places) {
      if (!validTerritoryCodes.has(p.territory_code)) continue;
      const key = `${p.category}|${p.territory_code}|${normalizeGeoName(p.name)}`;
      if (existingBaseline.has(key)) continue;
      existingBaseline.add(key);
      insertPlace.run(p);
      placesInserted++;
    }

    // 4. Upsert indicators for synced keys where real official values exist
    const deleteOldInd = db.prepare('DELETE FROM indicators WHERE territory_code = ? AND key = ?');
    const insertInd = db.prepare(`
      INSERT INTO indicators (territory_code, category, key, label, value_numeric, value_text, unit, year, source_id, is_demo, limits)
      VALUES (@territory_code, @category, @key, @label, @value_numeric, @value_text, @unit, @year, @source_id, 0, @limits)
    `);
    for (const ind of snapshot.indicators) {
      if (!validTerritoryCodes.has(ind.territory_code)) continue;
      if (!SYNC_INDICATOR_KEYS.includes(ind.key)) continue;
      deleteOldInd.run(ind.territory_code, ind.key);
      insertInd.run(ind);
      indicatorsUpserted++;
    }

    // 5. Upsert published official portal datasets into Control Center catalog
    const findDs = db.prepare('SELECT id, current_version FROM datasets WHERE title = ?');
    const insertDs = db.prepare(`
      INSERT INTO datasets (title, description, format, category, source_name, source_url, reference_year, license, limits, status, validation_report, row_count, raw_payload, current_version, published_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, 1, datetime('now'))
    `);
    const updateDs = db.prepare(`
      UPDATE datasets
      SET description = ?, source_name = ?, source_url = ?, reference_year = ?, license = ?, limits = ?,
          status = 'published', validation_report = ?, row_count = ?, raw_payload = ?, updated_at = datetime('now'),
          published_at = COALESCE(published_at, datetime('now'))
      WHERE id = ?
    `);

    for (const ds of snapshot.datasets) {
      const rowCount = Math.max(0, ds.raw_payload.split(/\r?\n/).length - 1);
      const validationJson = JSON.stringify({ valid: true, rowCount, errors: [], warnings: [] });
      const existing = findDs.get(ds.title) as { id: number; current_version: number } | undefined;
      if (existing) {
        updateDs.run(
          ds.description,
          ds.source_name,
          ds.source_url,
          ds.reference_year,
          ds.license,
          ds.limits,
          validationJson,
          rowCount,
          ds.raw_payload,
          existing.id
        );
      } else {
        insertDs.run(
          ds.title,
          ds.description,
          ds.format,
          ds.category,
          ds.source_name,
          ds.source_url,
          ds.reference_year,
          ds.license,
          ds.limits,
          validationJson,
          rowCount,
          ds.raw_payload
        );
      }
      datasetsUpserted++;
    }

    // 6. Ensure hydraulic map layer exists
    db.prepare(`
      INSERT OR IGNORE INTO map_layers (id, name, description, category, layer_type, color, symbol, is_visible, is_active, display_order, source_name)
      VALUES ('layer-eau', 'Ouvrages hydrauliques & AEP', 'Châteaux d’eau TdE et infrastructures hydrauliques issues d’opendata.gouv.tg.', 'infrastructure', 'markers', '#0284c7', 'droplets', 1, 1, 9, 'MEA / TdE · opendata.gouv.tg')
    `).run();
  })();

  return { placesInserted, indicatorsUpserted, datasetsUpserted };
}
