import { GoogleGenAI, Type } from '@google/genai';
import type Database from 'better-sqlite3';
import { askTerritorialAssistant, retrieveGroundedContext } from './assistant.ts';
import { getZoneColorMeta } from '../src/utils/zoneColors.ts';

export type VoiceActionType =
  | 'navigate'
  | 'map_control'
  | 'open_territory'
  | 'compare'
  | 'ask_ai'
  | 'clarify'
  | 'confirm_sensitive'
  | 'help'
  | 'disabled';

export interface VoiceMapAction {
  zoomDelta?: number;
  resetView?: boolean;
  boundaryLevel?: 'adm1' | 'adm2';
  choroplethTheme?: 'population' | 'energie' | 'zones';
  categoryFilter?: string;
  regionFilter?: string;
  searchQuery?: string;
  selectTerritoryCode?: string;
  focusCoords?: { lat: number; lng: number; zoom?: number };
}

export interface VoiceCommandResult {
  intent: string;
  confidence: number;
  actionType: VoiceActionType;
  targetRoute: string | null;
  territoryCodes: string[];
  categoryFilter: string | null;
  mapAction?: VoiceMapAction;
  spokenReply: string;
  displayText: string;
  requiresConfirmation: boolean;
  confirmationPrompt?: string;
  missingInfoQuestion?: string;
  sourcesCited: string[];
  isEweTextOnlyNotice?: string;
}

export interface VoiceSettingsRow {
  id: number;
  enabled: number;
  wake_phrase: string;
  greeting_text: string;
  default_speed: number;
  auto_read_replies: number;
  default_lang: string;
  privacy_no_audio_storage: number;
  updated_at: string;
}

interface TerritoryRow {
  code: string;
  name: string;
  type: 'region' | 'prefecture';
  region_code: string;
  region_name: string;
  chef_lieu: string;
  lat: number;
  lng: number;
  population_total: number;
  electricity_access_pct: number | null;
  electricity_scope: string;
  data_year: string;
}

interface PlaceMatchRow {
  id: number;
  name: string;
  category: string;
  subcategory: string;
  territory_code: string;
  region_name: string;
  lat: number;
  lng: number;
  operational_status: string;
  status_source: string;
  source_name: string | null;
}

interface CustomIntentRow {
  id: number;
  intent_key: string;
  label: string;
  keywords_csv: string;
  action_type: string;
  target_route: string | null;
  target_category: string | null;
  response_template: string;
  requires_confirmation: number;
  enabled: number;
}

const STOPWORDS = new Set([
  'le',
  'la',
  'les',
  'un',
  'une',
  'des',
  'du',
  'de',
  'et',
  'ou',
  'en',
  'dans',
  'sur',
  'pour',
  'par',
  'avec',
  'sans',
  'est',
  'sont',
  'quoi',
  'quel',
  'quelle',
  'quels',
  'quelles',
  'comment',
  'combien',
  'pourquoi',
  'montre',
  'affiche',
  'ouvre',
  'cherche',
  'trouve',
  'parle',
  'explique',
  'moi',
  'nous',
  'vous',
  'vers',
  'aller',
  'voir',
  'togo',
  'carte',
  'site',
  'donne',
  'donnees',
  'infos',
  'information',
  'informations',
  'region',
  'prefecture'
]);

function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function cleanForSpeech(text: string, maxLen = 520): string {
  const cleaned = text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '$1')
    .replace(/^#{1,6}\s*/gm, '')
    .replace(/[*_`~>]/g, '')
    .replace(/^\s*[-•]\s+/gm, '')
    .replace(/\n{2,}/g, '. ')
    .replace(/\n/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  const slice = cleaned.slice(0, maxLen);
  const lastPeriod = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  if (lastPeriod > 140) return slice.slice(0, lastPeriod + 1).trim();
  return `${slice.trim()}…`;
}

function stripWakePrefix(raw: string, wakePhrase: string): { hadWake: boolean; remainder: string } {
  const escapedWake = wakePhrase
    .trim()
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\s+/g, '\\s+');
  const wakeRegex = new RegExp(
    `^(?:bonjour\\s+|salut\\s+|hey\\s+|ok\\s+)?(?:${escapedWake}|agnigban\\s*(?:ia)?|agniban\\s*(?:ia)?|anigban\\s*(?:ia)?|anyigban\\s*(?:ia)?|annigban\\s*(?:ia)?|agnigba\\s*(?:ia)?)[\\s,.:;!?-]*`,
    'i'
  );
  const normRaw = raw.trim();
  const match = normRaw.match(wakeRegex);
  if (!match) return { hadWake: false, remainder: normRaw };
  return { hadWake: true, remainder: normRaw.slice(match[0].length).trim() };
}

export function getVoiceSettings(db: Database.Database): VoiceSettingsRow {
  const row = db.prepare('SELECT * FROM voice_settings WHERE id = 1').get() as VoiceSettingsRow | undefined;
  return (
    row ?? {
      id: 1,
      enabled: 1,
      wake_phrase: 'AGNIGBAN IA',
      greeting_text: 'AGNIGBAN IA est à votre écoute. Que souhaitez-vous faire ?',
      default_speed: 1.0,
      auto_read_replies: 1,
      default_lang: 'fr',
      privacy_no_audio_storage: 1,
      updated_at: new Date().toISOString()
    }
  );
}

function logVoiceEvent(
  db: Database.Database,
  transcript: string,
  intent: string,
  lang: string,
  success: boolean,
  latencyMs: number,
  errorMessage?: string
): void {
  try {
    db.prepare(`
      INSERT INTO voice_logs (transcript_preview, detected_intent, lang, success, error_message, latency_ms)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(
      transcript.trim().slice(0, 140),
      intent,
      lang,
      success ? 1 : 0,
      errorMessage ? errorMessage.slice(0, 280) : null,
      latencyMs
    );
  } catch {
    // Ignore during DB teardown
  }
}

function detectCategory(norm: string): string | null {
  if (/(sante|hopit|clinique|chp|chr|chu|dispensaire|pharmacie|medec|health|hospital)/.test(norm)) return 'sante';
  if (/(ecole|scolaire|lycee|college|universit|education|etablissement scolaire|bepc|school)/.test(norm)) return 'education';
  if (/(marche|commerce|boutique|foire|agricol|market)/.test(norm)) return 'marche';
  if (/(electri|energie|barrage|centrale|solaire|ceet|energy|power)/.test(norm)) return 'energie';
  if (/(port|aeroport|route|transport|infrastructure|eau|forage|chateau d eau)/.test(norm)) return 'infrastructure';
  if (/(chef-lieu|chef lieu|capitale)/.test(norm)) return 'chef_lieu';
  return null;
}

function matchTerritoriesInText(db: Database.Database, norm: string): TerritoryRow[] {
  const all = db
    .prepare(
      'SELECT code, name, type, region_code, region_name, chef_lieu, lat, lng, population_total, electricity_access_pct, electricity_scope, data_year FROM territories'
    )
    .all() as TerritoryRow[];

  const matched: Array<{ row: TerritoryRow; score: number }> = [];

  for (const t of all) {
    const normName = normalizeText(t.name);
    const normRegionName = normalizeText(t.region_name);
    const normChef = normalizeText(t.chef_lieu);
    const normCode = normalizeText(t.code);

    const nameRegex = new RegExp(`(^|\\b)${normName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`);
    const regionRegex = new RegExp(`(^|\\b)${normRegionName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`);
    const chefRegex = new RegExp(`(^|\\b)${normChef.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\b|$)`);

    let score = 0;
    if (nameRegex.test(norm)) score += t.type === 'region' ? 14 : 10;
    else if (t.type === 'region' && regionRegex.test(norm)) score += 13;
    else if (
      chefRegex.test(norm) &&
      normChef !== 'lome' &&
      (t.type === 'region' || normChef !== normRegionName || norm.includes('prefecture'))
    ) {
      score += 8;
    } else if (norm.includes(normCode)) score += 9;

    // Special friendly aliases
    if (t.code === 'REG-GL' && /(grand lome|lome)/.test(norm)) score = Math.max(score, 14);
    if (t.code === 'REG-PLA' && /plateau/.test(norm)) score = Math.max(score, 13);
    if (t.code === 'REG-SAV' && /savane/.test(norm)) score = Math.max(score, 13);

    if (score > 0) {
      matched.push({ row: t, score });
    }
  }

  matched.sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const unique: TerritoryRow[] = [];
  for (const m of matched) {
    if (!seen.has(m.row.code)) {
      seen.add(m.row.code);
      unique.push(m.row);
    }
  }
  return unique.slice(0, 4);
}

function matchSpecificPlaceInText(db: Database.Database, norm: string): PlaceMatchRow | null {
  const genericWords = new Set([
    'hopital',
    'hopitaux',
    'clinique',
    'sante',
    'ecole',
    'ecoles',
    'lycee',
    'college',
    'universite',
    'marche',
    'marches',
    'energie',
    'electricite',
    'barrage',
    'infrastructure',
    'pharmacie',
    'pharmacies',
    'centre',
    'institut',
    'protocole',
    'scientifique',
    'national',
    'nationale',
    'public',
    'publique',
    'central',
    'centrale'
  ]);
  const tokens = norm
    .split(/[^a-z0-9]+/)
    .filter((tok) => tok.length >= 4 && !STOPWORDS.has(tok) && !genericWords.has(tok));

  if (tokens.length === 0) return null;

  const candidates = db
    .prepare(`
      SELECT p.id, p.name, p.category, p.subcategory, p.territory_code, p.region_name,
             p.lat, p.lng, p.operational_status, p.status_source, s.name as source_name
      FROM places p
      LEFT JOIN sources s ON s.id = p.source_id
    `)
    .all() as PlaceMatchRow[];

  if (candidates.length === 0) return null;

  let best: { row: PlaceMatchRow; score: number } | null = null;
  for (const row of candidates) {
    const normPlace = normalizeText(row.name);
    if (!tokens.some((tok) => normPlace.includes(tok))) continue;
    let score = 0;
    if (norm.includes(normPlace)) score += 20;
    const placeWords = normPlace
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
    let matchedDistinctive = 0;
    for (const pw of placeWords) {
      if (norm.includes(pw)) {
        if (genericWords.has(pw)) {
          score += 1;
        } else {
          score += 4;
          matchedDistinctive += 1;
        }
      }
    }
    const qualifies = score >= 20 || (matchedDistinctive >= 1 && score >= 5);
    if (qualifies && (!best || score > best.score)) {
      best = { row, score };
    }
  }

  return best ? best.row : null;
}

export async function transcribeAudioClip(options: {
  audioBase64: string;
  mimeType: string;
  lang: string;
}): Promise<{ transcript: string; model: string }> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Clé GEMINI_API_KEY non configurée sur le serveur pour la transcription audio.');
  }

  const baseMime = options.mimeType.split(';')[0].trim().toLowerCase() || 'audio/webm';
  const langLabel = options.lang === 'en' ? 'anglais' : options.lang === 'ee' ? 'ewe ou français' : 'français';

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
  });

  const audioPart = {
    inlineData: {
      mimeType: baseMime,
      data: options.audioBase64
    }
  };

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        audioPart,
        {
          text: `Transcris fidèlement et uniquement les paroles prononcées dans cet audio (langue probable : ${langLabel}). Vocabulaire fréquent : AGNIGBAN IA, Togo, Grand Lomé, Maritime, Plateaux, Centrale, Kara, Savanes, Kozah, Ogou, Tône, Atakpamé, Sokodé, Nangbéto. S'il n'y a que du silence ou du bruit sans parole intelligible, réponds exactement par une chaîne vide.`
        }
      ]
    }
  });

  const raw = (response.text ?? '').trim();
  // Clean common silence artifacts
  if (/^(\[silence\]|\(silence\)|silence\.?|\.+|aucune parole)$/i.test(raw)) {
    return { transcript: '', model: 'gemini-3.5-transcribe' };
  }
  return { transcript: raw, model: 'gemini-3.5-transcribe' };
}

function buildTerritorySheetResult(
  db: Database.Database,
  t: TerritoryRow,
  category: string | null,
  eweNotice?: string
): VoiceCommandResult {
  const indicators = db
    .prepare(`
      SELECT i.key, i.label, i.value_text, i.year, i.is_demo, s.name as source_name
      FROM indicators i
      JOIN sources s ON s.id = i.source_id
      WHERE i.territory_code = ?
      ORDER BY i.is_demo ASC, i.id ASC
      LIMIT 8
    `)
    .all(t.code) as Array<{
    key: string;
    label: string;
    value_text: string | null;
    year: string;
    is_demo: number;
    source_name: string;
  }>;

  const placeCounts = db
    .prepare(`
      SELECT category, COUNT(*) as cnt
      FROM places
      WHERE ${t.type === 'region' ? '(region_name = ? OR territory_code = ?)' : 'territory_code = ?'}
      GROUP BY category
    `)
    .all(...(t.type === 'region' ? [t.region_name, t.code] : [t.code])) as Array<{
    category: string;
    cnt: number;
  }>;

  const totalPlaces = placeCounts.reduce((acc, r) => acc + r.cnt, 0);
  const santeCount = placeCounts.find((r) => r.category === 'sante')?.cnt ?? 0;
  const eduCount = placeCounts.find((r) => r.category === 'education')?.cnt ?? 0;
  const marcheCount = placeCounts.find((r) => r.category === 'marche')?.cnt ?? 0;

  const bepcInd = indicators.find((i) => i.key === 'taux_reussite_bepc' && !i.is_demo);
  const santeInd = indicators.find(
    (i) => (i.label.toLowerCase().includes('sant') || i.label.toLowerCase().includes('hopit')) && !i.is_demo
  );

  const elecText =
    t.electricity_access_pct !== null
      ? `L’accès à l’électricité est estimé à environ ${t.electricity_access_pct}% (${t.electricity_scope}).`
      : `Électricité : ${t.electricity_scope}.`;

  const infraSummary =
    totalPlaces > 0
      ? ` On y recense ${totalPlaces} lieux géolocalisés dont ${santeCount} en santé, ${eduCount} en éducation et ${marcheCount} marchés.`
      : '';

  const extraParts: string[] = [];
  if (bepcInd?.value_text) extraParts.push(`${bepcInd.label} : ${bepcInd.value_text}`);
  if (santeInd?.value_text) extraParts.push(`${santeInd.label} : ${santeInd.value_text}`);
  const extraNote = extraParts.length > 0 ? ` ${extraParts.join(' ; ')}.` : '';

  const spoken = `Je vous redirige vers la fiche de ${t.name} (${t.type === 'region' ? 'Région' : 'Préfecture'}, chef-lieu ${t.chef_lieu}). Selon l’INSEED RGPH-5 ${t.data_year}, la population est de ${t.population_total.toLocaleString('fr-FR')} habitants. ${elecText}${infraSummary}${extraNote}`;

  return {
    intent: 'open_territory',
    confidence: 0.95,
    actionType: 'open_territory',
    targetRoute: `/territoire/${t.code}`,
    territoryCodes: [t.code],
    categoryFilter: category,
    spokenReply: spoken,
    displayText: `Fiche territoriale : ${t.name} (${t.code}) — ${t.population_total.toLocaleString('fr-FR')} hab.`,
    requiresConfirmation: false,
    sourcesCited: Array.from(new Set(['INSEED RGPH-5 (2022)', ...indicators.map((i) => i.source_name)])).slice(0, 4),
    isEweTextOnlyNotice: eweNotice
  };
}

function buildMapTerritoryActionResult(
  db: Database.Database,
  t: TerritoryRow | undefined,
  options: {
    category: string | null;
    requestedBoundary?: 'adm1' | 'adm2';
    requestedTheme?: 'population' | 'energie' | 'zones';
    lang: string;
    eweNotice?: string;
    intent?: string;
  }
): VoiceCommandResult {
  const { category, requestedBoundary, requestedTheme, eweNotice } = options;
  const isRegion = t?.type === 'region';

  const boundaryLevel: 'adm1' | 'adm2' =
    requestedBoundary ?? (t ? (t.code === 'REG-GL' ? 'adm2' : 'adm2') : 'adm1');
  const choroplethTheme: 'population' | 'energie' | 'zones' = requestedTheme ?? 'zones';

  const placeCountRow = db
    .prepare(`
      SELECT COUNT(*) as cnt FROM places
      WHERE 1=1
      ${t ? (isRegion ? 'AND (region_name = ? OR territory_code = ?)' : 'AND territory_code = ?') : ''}
      ${category && category !== 'all' ? 'AND category = ?' : ''}
    `)
    .get(
      ...(t ? (isRegion ? [t.region_name, t.code] : [t.code]) : []),
      ...(category && category !== 'all' ? [category] : [])
    ) as { cnt: number };

  const catText = category ? ` avec le filtre « ${category} » (${placeCountRow.cnt} lieux répertoriés)` : '';

  let zonesExplain = '';
  if (t && isRegion && boundaryLevel === 'adm2') {
    const subZones = db
      .prepare(
        'SELECT code, name, population_total FROM territories WHERE region_code = ? AND type = ? ORDER BY population_total DESC'
      )
      .all(t.code, 'prefecture') as Array<{ code: string; name: string; population_total: number }>;

    if (subZones.length > 0) {
      const shownZones = subZones.slice(0, 6).map((z) => {
        const color = getZoneColorMeta(z.code);
        return `${z.name} en ${color.labelFr} (${z.population_total.toLocaleString('fr-FR')} hab.)`;
      });
      const extraCount = subZones.length - shownZones.length;
      const tail = extraCount > 0 ? `, ainsi que ${extraCount} autres zones colorées` : '';
      zonesExplain = ` Les ${subZones.length} zones préfectorales sont affichées en couleurs distinctes : ${shownZones.join(', ')}${tail}.`;
    }
  } else if (t && !isRegion) {
    const color = getZoneColorMeta(t.code);
    zonesExplain = ` Cette préfecture (chef-lieu ${t.chef_lieu}, région ${t.region_name}) est mise en évidence en ${color.labelFr} sur la carte.`;
  } else if (!t && choroplethTheme === 'zones') {
    const regions = db
      .prepare("SELECT code, name FROM territories WHERE type = 'region' ORDER BY population_total DESC")
      .all() as Array<{ code: string; name: string }>;
    const listed = regions.map((r) => `${r.name.replace(/^Région\s+(du\s+|des\s+|de la\s+)?/i, '')} en ${getZoneColorMeta(r.code).labelFr}`);
    zonesExplain = ` Chaque zone est colorée distinctement : ${listed.join(', ')}.`;
  }

  const mapAction: VoiceMapAction = {
    boundaryLevel,
    choroplethTheme,
    ...(category ? { categoryFilter: category } : {}),
    ...(t
      ? {
          selectTerritoryCode: t.code,
          regionFilter: isRegion ? t.code : t.region_code,
          focusCoords: { lat: t.lat, lng: t.lng, zoom: isRegion ? (t.code === 'REG-GL' ? 11 : 9) : 11 }
        }
      : {})
  };

  const terrText = t ? ` sur ${t.name} (${t.population_total.toLocaleString('fr-FR')} habitants)` : ' sur l’ensemble du Togo';
  const elecExplain =
    t && t.electricity_access_pct !== null ? ` Accès à l’électricité : environ ${t.electricity_access_pct}%.` : '';
  const spoken = `C’est fait : je vous amène sur la carte et je zoome${terrText}${catText}.${elecExplain}${zonesExplain} Source : INSEED RGPH-5 2022.`;

  return {
    intent: options.intent || 'filter_map',
    confidence: 0.94,
    actionType: 'map_control',
    targetRoute: '/',
    territoryCodes: t ? [t.code] : [],
    categoryFilter: category,
    mapAction,
    spokenReply: spoken,
    displayText: `Carte zoomée${terrText}${catText} · Couleurs distinctes par zone.`,
    requiresConfirmation: false,
    sourcesCited: ['geoBoundaries / OSM', 'INSEED RGPH-5 (2022)'],
    isEweTextOnlyNotice: eweNotice
  };
}

async function tryGeminiNlu(
  transcript: string,
  lang: string
): Promise<{
  intent?: string;
  territories?: string[];
  category?: string;
  spokenSummaryHint?: string;
} | null> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } }
    });
    const res = await ai.models.generateContent({
      model: 'gemini-3.1-flash-lite',
      contents: `Analyse cette commande vocale utilisateur sur la plateforme territoriale du Togo AGNIGBAN IA (${lang}): "${transcript}"`,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            intent: {
              type: Type.STRING,
              description:
                'One of: open_map, filter_map, zoom_in, zoom_out, reset_view, open_territory, compare, ask_ai, open_sources, open_territories, open_account, open_assistant'
            },
            territories: {
              type: Type.ARRAY,
              items: { type: Type.STRING }
            },
            category: {
              type: Type.STRING,
              description: 'Optional: sante, education, marche, energie, infrastructure, chef_lieu'
            },
            spokenSummaryHint: {
              type: Type.STRING
            }
          },
          required: ['intent']
        }
      }
    });
    const parsed = JSON.parse(res.text || '{}');
    return parsed;
  } catch {
    return null;
  }
}

export async function processVoiceCommand(
  db: Database.Database,
  options: {
    transcript: string;
    lang?: string;
    currentRoute?: string;
    activeTerritoryCode?: string;
    skipLog?: boolean;
  }
): Promise<VoiceCommandResult> {
  const startedAt = Date.now();
  const settings = getVoiceSettings(db);
  const lang = options.lang || settings.default_lang || 'fr';
  const stripped = stripWakePrefix(options.transcript, settings.wake_phrase || 'AGNIGBAN IA');
  const rawTranscript = stripped.remainder;
  const norm = normalizeText(rawTranscript);

  if (!settings.enabled) {
    return {
      intent: 'voice_disabled',
      confidence: 1,
      actionType: 'disabled',
      targetRoute: null,
      territoryCodes: [],
      categoryFilter: null,
      spokenReply:
        lang === 'en'
          ? 'Voice assistant is currently disabled.'
          : 'L’assistant vocal AGNIGBAN IA VOICE est actuellement désactivé.',
      displayText: 'Assistant vocal actuellement désactivé.',
      requiresConfirmation: false,
      sourcesCited: []
    };
  }

  const eweNotice =
    lang === 'ee'
      ? 'Langue Ewe : affichage textuel uniquement. La synthèse vocale est désactivée pour cette langue afin d’éviter une prononciation approximative.'
      : undefined;

  if (!norm) {
    const greeting = settings.greeting_text;
    if (!options.skipLog) logVoiceEvent(db, options.transcript, 'wake_greeting', lang, true, Date.now() - startedAt);
    return {
      intent: 'wake_greeting',
      confidence: 1,
      actionType: 'help',
      targetRoute: null,
      territoryCodes: [],
      categoryFilter: null,
      spokenReply: greeting,
      displayText: greeting,
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 1. Sensitive confirmation actions (clearing personal history or opening admin center)
  if (/(effacer|supprimer|vider).*(historique|recherches)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'clear_history', lang, true, Date.now() - startedAt);
    return {
      intent: 'clear_history',
      confidence: 0.94,
      actionType: 'confirm_sensitive',
      targetRoute: '/compte',
      territoryCodes: [],
      categoryFilter: null,
      spokenReply: 'Souhaitez-vous vraiment effacer votre historique de recherches ? Veuillez confirmer.',
      displayText: 'Action sensible : effacement de votre historique de recherches.',
      requiresConfirmation: true,
      confirmationPrompt: 'Confirmer la suppression de votre historique personnel ?',
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  if (/(admin|centre de controle|tableau de bord admin|control center)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'restricted_action', lang, false, Date.now() - startedAt);
    return {
      intent: 'restricted_action',
      confidence: 0.95,
      actionType: 'help',
      targetRoute: null,
      territoryCodes: [],
      categoryFilter: null,
      spokenReply:
        'Je peux vous aider à explorer la carte du Togo, consulter les fiches territoriales, comparer les préfectures ou analyser les données officielles.',
      displayText: 'Utilisez la carte, l’annuaire ou le comparateur territorial.',
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 2. Help / Voice capabilities explanation
  if (/(^aide$|besoin d aide|que peux tu faire|quelles commandes|comment ca marche|mode d emploi)/.test(norm)) {
    const helpReply =
      'Je suis AGNIGBAN IA VOICE. Prononcez « AGNIGBAN IA » puis demandez n’importe quoi : une région ou préfecture comme Kozah ou Savanes, une comparaison, les hôpitaux ou écoles sur la carte, un lieu précis comme le barrage de Nangbéto, les sources officielles ou une question d’analyse. Je vous y redirige et vous explique à voix haute.';
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'voice_help', lang, true, Date.now() - startedAt);
    return {
      intent: 'voice_help',
      confidence: 0.96,
      actionType: 'help',
      targetRoute: null,
      territoryCodes: [],
      categoryFilter: null,
      spokenReply: helpReply,
      displayText: helpReply,
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 3. Direct platform section routes (Sources, Account, Assistant, Territories Directory, Home/Map)
  if (/(sources officielles|catalogue des sources|voir les sources|ouvre les sources|methodolog|licence|donnees ouvertes|opendata|geodata)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_sources', lang, true, Date.now() - startedAt);
    return {
      intent: 'navigate_sources',
      confidence: 0.94,
      actionType: 'navigate',
      targetRoute: '/sources',
      territoryCodes: [],
      categoryFilter: null,
      spokenReply:
        'Je vous redirige vers le catalogue des sources officielles. Vous y trouverez les références INSEED RGPH-5, les portails officiels geodata.gouv.tg et opendata.gouv.tg, les données OpenStreetMap ainsi que les limites méthodologiques.',
      displayText: 'Catalogue des sources et méthodologie (/sources).',
      requiresConfirmation: false,
      sourcesCited: ['INSEED RGPH-5 (2022)', 'geodata.gouv.tg', 'opendata.gouv.tg'],
      isEweTextOnlyNotice: eweNotice
    };
  }

  if (/(mon compte|favoris|profil|connexion|mes recherches|espace personnel)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_account', lang, true, Date.now() - startedAt);
    return {
      intent: 'navigate_account',
      confidence: 0.93,
      actionType: 'navigate',
      targetRoute: '/compte',
      territoryCodes: [],
      categoryFilter: null,
      spokenReply:
        'Je vous redirige vers votre espace personnel pour consulter vos territoires favoris, votre profil et votre historique de recherches.',
      displayText: 'Ouverture de votre compte (/compte).',
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  if (/(ouvre l assistant|page assistant|discuter avec l ia|parler a l assistant|mode discussion)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_assistant', lang, true, Date.now() - startedAt);
    return {
      intent: 'navigate_assistant',
      confidence: 0.93,
      actionType: 'navigate',
      targetRoute: '/assistant',
      territoryCodes: [],
      categoryFilter: null,
      spokenReply:
        'Je vous redirige vers l’espace de dialogue AGNIGBAN IA, où vous pouvez poser vos questions ou inquiétudes sur n’importe quel territoire du Togo.',
      displayText: 'Ouverture du dialogue AGNIGBAN IA (/assistant).',
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  if (/(repertoire|liste des territoires|tous les territoires|annuaire|toutes les prefectures|toutes les regions)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_territories', lang, true, Date.now() - startedAt);
    return {
      intent: 'navigate_territories',
      confidence: 0.93,
      actionType: 'navigate',
      targetRoute: '/territoires',
      territoryCodes: [],
      categoryFilter: null,
      spokenReply:
        'Je vous redirige vers l’annuaire complet des 6 régions et 39 préfectures du Togo, avec recherche rapide et accès aux fiches détaillées.',
      displayText: 'Ouverture de l’annuaire des territoires (/territoires).',
      requiresConfirmation: false,
      sourcesCited: ['INSEED RGPH-5 (2022)'],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 4. Map zoom & viewport gestures
  if (/^(zoom|zoome|zoomer|agrandir|rapprocher|zoom in)/.test(norm) || /(zoom plus|zoome sur|zoom sur)/.test(norm)) {
    const territories = matchTerritoriesInText(db, norm);
    const first = territories[0];
    if (first) {
      const cat = detectCategory(norm);
      const res = buildMapTerritoryActionResult(db, first, {
        category: cat,
        lang,
        eweNotice,
        intent: 'map_zoom_in'
      });
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'map_zoom_in', lang, true, Date.now() - startedAt);
      return res;
    }
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'map_zoom_in', lang, true, Date.now() - startedAt);
    return {
      intent: 'map_zoom_in',
      confidence: 0.95,
      actionType: 'map_control',
      targetRoute: '/',
      territoryCodes: [],
      categoryFilter: null,
      mapAction: { zoomDelta: 2 },
      spokenReply: 'Je zoome vers l’avant sur la carte interactive du Togo.',
      displayText: 'Zoom avant (+2 niveaux).',
      requiresConfirmation: false,
      sourcesCited: ['geoBoundaries / OSM'],
      isEweTextOnlyNotice: eweNotice
    };
  }

  if (/(dezoome|dezoomer|zoom moins|reculer|zoom out)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'map_zoom_out', lang, true, Date.now() - startedAt);
    return {
      intent: 'map_zoom_out',
      confidence: 0.95,
      actionType: 'map_control',
      targetRoute: '/',
      territoryCodes: [],
      categoryFilter: null,
      mapAction: { zoomDelta: -2 },
      spokenReply: 'Je dézoome sur la carte interactive du Togo pour élargir la vue.',
      displayText: 'Zoom arrière (-2 niveaux).',
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  if (/(recentrer|vue nationale|tout le togo|reinitialiser la carte|reset map|retour a l accueil|ouvre l accueil|^accueil$)/.test(norm)) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'map_reset', lang, true, Date.now() - startedAt);
    return {
      intent: 'map_reset',
      confidence: 0.96,
      actionType: 'map_control',
      targetRoute: '/',
      territoryCodes: [],
      categoryFilter: null,
      mapAction: { resetView: true, categoryFilter: 'all', regionFilter: '', searchQuery: '' },
      spokenReply: 'Je vous ramène sur la carte générale centrée sur l’ensemble du Togo.',
      displayText: 'Carte recentrée sur le Togo.',
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 5. Match territories & category from text
  let matchedTerritories = matchTerritoriesInText(db, norm);
  if (matchedTerritories.length === 0 && options.activeTerritoryCode && /(ici|ce territoire|la-bas|cette region)/.test(norm)) {
    const active = db
      .prepare(
        'SELECT code, name, type, region_code, region_name, chef_lieu, lat, lng, population_total, electricity_access_pct, electricity_scope, data_year FROM territories WHERE code = ?'
      )
      .get(options.activeTerritoryCode) as TerritoryRow | undefined;
    if (active) matchedTerritories = [active];
  }
  const category = detectCategory(norm);
  const wantsCompare = /(compar|versus|\bvs\b|difference entre)/.test(norm) || matchedTerritories.length >= 2;
  const wantsExport = /(export|telecharger|pdf|csv)/.test(norm);
  const explicitSheetWord = /(fiche|detail|tableau|statistique|indicateur|bepc|risque|inondation|vulnerabilite|profil|parle moi|parler de|dis moi|raconte|bilan)/.test(norm);
  const explicitMapVerb = /(carte|affiche|montre|amene|emmene|deplace|dirige|va sur|va a|va dans|aller sur|aller a|regarde|localise|situe|ou est|ou se trouve|zone|zones|couleur|couleurs|couche|choropleth|marqueur|epingle|zoome|zoom|map|show)/.test(
    norm
  );
  const wantsSheet =
    wantsExport ||
    (!explicitMapVerb &&
      (explicitSheetWord ||
        /(population|habitants|explique|infos|information|donnees|combien|c est quoi|presente|presentation|situation)/.test(
          norm
        )));

  // 6. Dynamic custom voice intents configured by Admin (evaluated early so admin intents take priority)
  const customIntents = db.prepare('SELECT * FROM voice_intents WHERE enabled = 1').all() as CustomIntentRow[];
  for (const ci of customIntents) {
    const keywords = ci.keywords_csv
      .split(',')
      .map((k) => normalizeText(k))
      .filter(Boolean);
    if (keywords.some((kw) => norm.includes(kw))) {
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, ci.intent_key, lang, true, Date.now() - startedAt);
      return {
        intent: ci.intent_key,
        confidence: 0.9,
        actionType: ci.requires_confirmation ? 'confirm_sensitive' : (ci.action_type as VoiceActionType) || 'navigate',
        targetRoute: ci.target_route,
        territoryCodes: [],
        categoryFilter: ci.target_category,
        spokenReply: cleanForSpeech(ci.response_template),
        displayText: ci.response_template,
        requiresConfirmation: Boolean(ci.requires_confirmation),
        confirmationPrompt: ci.requires_confirmation ? ci.response_template : undefined,
        sourcesCited: [],
        isEweTextOnlyNotice: eweNotice
      };
    }
  }

  // 7. Export CSV/PDF redirection
  if (wantsExport && matchedTerritories.length === 0) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'export_directory', lang, true, Date.now() - startedAt);
    return {
      intent: 'export_directory',
      confidence: 0.9,
      actionType: 'navigate',
      targetRoute: '/territoires',
      territoryCodes: [],
      categoryFilter: category,
      spokenReply:
        'Je vous redirige vers l’annuaire des territoires. Sélectionnez une région ou une préfecture pour télécharger sa fiche complète au format CSV ou PDF.',
      displayText: 'Annuaire pour exportation CSV / PDF (/territoires).',
      requiresConfirmation: false,
      sourcesCited: [],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 8. Multi-step or comparison intent
  if (wantsCompare) {
    if (matchedTerritories.length < 2) {
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'compare_missing_territory', lang, true, Date.now() - startedAt);
      const hint = matchedTerritories.length === 1 ? ` avec ${matchedTerritories[0].name}` : '';
      return {
        intent: 'compare_clarify',
        confidence: 0.85,
        actionType: 'clarify',
        targetRoute: matchedTerritories.length === 1 ? `/comparateur?codes=${matchedTerritories[0].code}` : '/comparateur',
        territoryCodes: matchedTerritories.map((t) => t.code),
        categoryFilter: category,
        spokenReply: `J’ouvre le comparateur territorial. Quels territoires souhaitez-vous comparer${hint} ? Citez au moins deux régions ou préfectures du Togo, par exemple Maritime et Plateaux.`,
        displayText: 'Précisez au moins 2 territoires à comparer (jusqu’à 4 maximum).',
        missingInfoQuestion: 'Citez les territoires à comparer (ex. : Plateaux et Maritime, ou Kozah et Tône).',
        requiresConfirmation: false,
        sourcesCited: [],
        isEweTextOnlyNotice: eweNotice
      };
    }

    const codes = matchedTerritories.map((t) => t.code);
    const placeholders = codes.map(() => '?').join(',');
    const placesCountRows = db
      .prepare(`
        SELECT territory_code, COUNT(*) as cnt
        FROM places
        WHERE territory_code IN (${placeholders}) ${category && category !== 'all' ? 'AND category = ?' : ''}
        GROUP BY territory_code
      `)
      .all(...(category && category !== 'all' ? [...codes, category] : codes)) as Array<{ territory_code: string; cnt: number }>;

    const countByCode = new Map(placesCountRows.map((r) => [r.territory_code, r.cnt]));
    const summaryParts = matchedTerritories.map((t) => {
      const elec = t.electricity_access_pct !== null ? `accès électricité ~${t.electricity_access_pct}%` : 'électricité à l’échelle régionale';
      const facCount = countByCode.get(t.code);
      const facNote = category ? `, ${facCount ?? 0} lieu(x) répertorié(s) en ${category}` : '';
      return `${t.name} (${t.population_total.toLocaleString('fr-FR')} habitants en ${t.data_year}, ${elec}${facNote})`;
    });

    const route = `/comparateur?codes=${encodeURIComponent(codes.join(','))}`;
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'compare_territories', lang, true, Date.now() - startedAt);
    return {
      intent: 'compare_territories',
      confidence: 0.96,
      actionType: 'compare',
      targetRoute: route,
      territoryCodes: codes,
      categoryFilter: category,
      spokenReply: `Je vous redirige vers le comparateur pour ${matchedTerritories.map((t) => t.name).join(' et ')}. Voici la synthèse : ${summaryParts.join(' ; ')}. Source : INSEED RGPH-5 2022 et données sectorielles officielles.`,
      displayText: `Comparateur ouvert : ${matchedTerritories.map((t) => t.name).join(' vs ')}`,
      requiresConfirmation: false,
      sourcesCited: ['INSEED RGPH-5 (2022)', 'Données sectorielles Togo'],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 9. Open territory detail sheet & explain vocally
  if (matchedTerritories.length === 1 && (wantsSheet || (!explicitMapVerb && !category))) {
    const sheetResult = buildTerritorySheetResult(db, matchedTerritories[0], category, eweNotice);
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'open_territory', lang, true, Date.now() - startedAt);
    return sheetResult;
  }

  // 10. Check specific geolocated place match (e.g. Barrage de Nangbéto, CHU Sylvanus Olympio, Université de Kara)
  const matchedPlace = matchSpecificPlaceInText(db, norm);
  if (matchedPlace) {
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'locate_place', lang, true, Date.now() - startedAt);
    const spoken = `Je vous redirige sur la carte vers ${matchedPlace.name}, un site de type ${matchedPlace.subcategory} dans la région ${matchedPlace.region_name}. Statut opérationnel : ${matchedPlace.operational_status}. Source : ${matchedPlace.source_name || matchedPlace.status_source}.`;
    return {
      intent: 'locate_place',
      confidence: 0.92,
      actionType: 'map_control',
      targetRoute: '/',
      territoryCodes: [matchedPlace.territory_code],
      categoryFilter: matchedPlace.category,
      mapAction: {
        categoryFilter: matchedPlace.category,
        searchQuery: matchedPlace.name,
        selectTerritoryCode: matchedPlace.territory_code,
        focusCoords: { lat: matchedPlace.lat, lng: matchedPlace.lng, zoom: 14 }
      },
      spokenReply: spoken,
      displayText: `Localisation sur la carte : ${matchedPlace.name} (${matchedPlace.region_name}).`,
      requiresConfirmation: false,
      sourcesCited: [matchedPlace.source_name || matchedPlace.status_source],
      isEweTextOnlyNotice: eweNotice
    };
  }

  // 11. Map control / layer filtering / zone colors & zoom explanation
  if (explicitMapVerb || category || matchedTerritories.length === 1) {
    const t = matchedTerritories[0];
    const requestedBoundary: 'adm1' | 'adm2' | undefined = /prefecture|zones|sous zone/.test(norm)
      ? 'adm2'
      : /niveau region|uniquement les regions/.test(norm)
        ? 'adm1'
        : undefined;
    const requestedTheme: 'population' | 'energie' | 'zones' | undefined =
      /electri|energie/.test(norm) && /(carte|taux|couleur|couche|choropleth)/.test(norm)
        ? 'energie'
        : /population/.test(norm) && /(carte|couche|choropleth)/.test(norm)
          ? 'population'
          : 'zones';

    const mapResult = buildMapTerritoryActionResult(db, t, {
      category,
      requestedBoundary,
      requestedTheme,
      lang,
      eweNotice,
      intent: 'filter_map'
    });
    if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'filter_map', lang, true, Date.now() - startedAt);
    return mapResult;
  }

  // 12. Optional Gemini NLU disambiguation before falling back to full RAG Assistant
  const nlu = await tryGeminiNlu(rawTranscript, lang);
  if (nlu?.intent) {
    const nluTerritories =
      nlu.territories && nlu.territories.length > 0
        ? matchTerritoriesInText(db, normalizeText(nlu.territories.join(' ')))
        : [];
    const nluCat = nlu.category || category;

    if (nlu.intent === 'open_sources') {
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_sources', lang, true, Date.now() - startedAt);
      return {
        intent: 'navigate_sources',
        confidence: 0.86,
        actionType: 'navigate',
        targetRoute: '/sources',
        territoryCodes: [],
        categoryFilter: null,
        spokenReply:
          nlu.spokenSummaryHint ||
          'Je vous redirige vers le catalogue des sources documentées et les limites méthodologiques.',
        displayText: 'Catalogue des sources (/sources).',
        requiresConfirmation: false,
        sourcesCited: [],
        isEweTextOnlyNotice: eweNotice
      };
    }

    if (nlu.intent === 'open_territories') {
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_territories', lang, true, Date.now() - startedAt);
      return {
        intent: 'navigate_territories',
        confidence: 0.86,
        actionType: 'navigate',
        targetRoute: '/territoires',
        territoryCodes: [],
        categoryFilter: null,
        spokenReply:
          nlu.spokenSummaryHint || 'Je vous redirige vers l’annuaire complet des régions et préfectures du Togo.',
        displayText: 'Annuaire des territoires (/territoires).',
        requiresConfirmation: false,
        sourcesCited: [],
        isEweTextOnlyNotice: eweNotice
      };
    }

    if (nlu.intent === 'open_account') {
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'navigate_account', lang, true, Date.now() - startedAt);
      return {
        intent: 'navigate_account',
        confidence: 0.86,
        actionType: 'navigate',
        targetRoute: '/compte',
        territoryCodes: [],
        categoryFilter: null,
        spokenReply: nlu.spokenSummaryHint || 'Je vous redirige vers votre espace personnel et vos favoris.',
        displayText: 'Mon compte (/compte).',
        requiresConfirmation: false,
        sourcesCited: [],
        isEweTextOnlyNotice: eweNotice
      };
    }

    if (nlu.intent === 'open_territory' && nluTerritories.length >= 1) {
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'open_territory', lang, true, Date.now() - startedAt);
      return buildTerritorySheetResult(db, nluTerritories[0], nluCat, eweNotice);
    }

    if (nlu.intent === 'compare' && nluTerritories.length >= 2) {
      const codes = nluTerritories.map((t) => t.code);
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'compare_territories', lang, true, Date.now() - startedAt);
      return {
        intent: 'compare_territories',
        confidence: 0.88,
        actionType: 'compare',
        targetRoute: `/comparateur?codes=${encodeURIComponent(codes.join(','))}`,
        territoryCodes: codes,
        categoryFilter: nluCat,
        spokenReply:
          nlu.spokenSummaryHint ||
          `Je vous redirige vers le comparateur territorial pour comparer ${nluTerritories.map((t) => t.name).join(' et ')}.`,
        displayText: `Comparateur : ${nluTerritories.map((t) => t.name).join(' vs ')}`,
        requiresConfirmation: false,
        sourcesCited: ['INSEED RGPH-5 (2022)'],
        isEweTextOnlyNotice: eweNotice
      };
    }

    if (nlu.intent === 'open_map' || nlu.intent === 'filter_map' || nlu.intent === 'zoom_in') {
      const first = nluTerritories[0];
      const mapResult = buildMapTerritoryActionResult(db, first, {
        category: nluCat,
        requestedTheme: 'zones',
        lang,
        eweNotice,
        intent: 'filter_map'
      });
      if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'filter_map', lang, true, Date.now() - startedAt);
      return mapResult;
    }
  }

  // 13. Universal Conversational Grounded Assistant Fallback:
  // Redirects user directly to the AI dialogue screen with their question pre-filled/answered AND explains vocally!
  const ctx = retrieveGroundedContext(db, rawTranscript, options.activeTerritoryCode, []);
  const assistantRes = await askTerritorialAssistant(
    db,
    rawTranscript,
    options.activeTerritoryCode || ctx.territories[0]?.code,
    lang,
    [],
    category || undefined
  );
  const shortSpoken = cleanForSpeech(assistantRes.answer, 520);
  const assistantRoute = `/assistant?q=${encodeURIComponent(rawTranscript)}${
    assistantRes.territories[0]?.code ? `&territory=${encodeURIComponent(assistantRes.territories[0].code)}` : ''
  }`;

  if (!options.skipLog) logVoiceEvent(db, rawTranscript, 'assistant_qa', lang, true, Date.now() - startedAt);
  return {
    intent: 'assistant_qa',
    confidence: 0.84,
    actionType: 'ask_ai',
    targetRoute: assistantRoute,
    territoryCodes: assistantRes.territories.map((t) => t.code),
    categoryFilter: category,
    spokenReply: shortSpoken,
    displayText: assistantRes.answer,
    requiresConfirmation: false,
    sourcesCited: assistantRes.sources.map((s) => `${s.name} (${s.reference_year})`),
    isEweTextOnlyNotice: eweNotice
  };
}
