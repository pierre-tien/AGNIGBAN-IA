import { GoogleGenAI, type Content } from '@google/genai';
import type Database from 'better-sqlite3';

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export interface AssistantTerritoryMatch {
  code: string;
  name: string;
  type: string;
  region_name: string;
  chef_lieu: string;
  population_total: number;
  electricity_access_pct: number | null;
  electricity_scope: string;
  data_year: string;
  data_limits: string;
}

export interface AssistantIndicatorMatch {
  territory_code: string;
  territory_name: string;
  category: string;
  label: string;
  value_text: string | null;
  unit: string;
  year: string;
  is_demo: boolean;
  source_name: string;
  source_url: string;
  limits: string;
}

export interface AssistantPlaceMatch {
  name: string;
  category: string;
  subcategory: string;
  region_name: string;
  territory_code: string;
  operational_status: string;
  source_name: string;
}

export interface AssistantResponse {
  mode: 'rag_ai' | 'structured_search';
  aiConnected: boolean;
  notice?: string;
  answer: string;
  territories: AssistantTerritoryMatch[];
  indicators: AssistantIndicatorMatch[];
  places: AssistantPlaceMatch[];
  sources: Array<{ id: string; name: string; producer: string; url: string; reference_year: string }>;
}

export interface AiSettingsRow {
  enabled: number;
  provider: string;
  model: string;
  max_history_turns: number;
  rate_limit_per_min: number;
  rag_enabled: number;
  system_tone: string;
  custom_notice: string;
}

export const ALLOWED_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash'
] as const;

export function getAiSettings(db: Database.Database): AiSettingsRow {
  const row = db.prepare('SELECT * FROM ai_settings WHERE id = 1').get() as AiSettingsRow | undefined;
  return (
    row ?? {
      enabled: 1,
      provider: 'gemini',
      model: 'gemini-4-hydrogen',
      max_history_turns: 12,
      rate_limit_per_min: 20,
      rag_enabled: 1,
      system_tone: 'bienveillant_rigoureux',
      custom_notice: ''
    }
  );
}

function logAiEvent(
  db: Database.Database,
  question: string,
  mode: string,
  model: string,
  lang: string,
  success: boolean,
  latencyMs: number,
  errorMessage?: string
): void {
  try {
    db.prepare(`
      INSERT INTO ai_logs (question_preview, mode, model, lang, success, error_message, latency_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      question.trim().slice(0, 140),
      mode,
      model,
      lang,
      success ? 1 : 0,
      errorMessage ? errorMessage.slice(0, 300) : null,
      latencyMs
    );
  } catch {
    // Ignore logging errors during shutdown
  }
}

function normalizeQueryTokens(q: string): string[] {
  return q
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .split(/[^a-z0-9-]+/)
    .filter((w) => w.length >= 2);
}

export function retrieveGroundedContext(
  db: Database.Database,
  question: string,
  territoryCode?: string,
  history: ChatTurn[] = []
) {
  const allTerritories = db
    .prepare('SELECT * FROM territories')
    .all() as Array<AssistantTerritoryMatch & { chef_lieu: string }>;

  const historyUserText = history
    .filter((h) => h.role === 'user')
    .slice(-4)
    .map((h) => h.text)
    .join(' ');

  const tokens = normalizeQueryTokens(`${question} ${historyUserText}`);

  const matchedTerritories = allTerritories.filter((t) => {
    if (territoryCode && t.code === territoryCode) return true;
    const hay = `${t.name} ${t.chef_lieu} ${t.region_name} ${t.code}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');
    return tokens.some((tok) => hay.includes(tok));
  });

  const selectedTerritories =
    matchedTerritories.length > 0
      ? matchedTerritories.slice(0, 6)
      : allTerritories.filter((t) => t.type === 'region').slice(0, 6);

  const codes = selectedTerritories.map((t) => t.code);
  let indicators: AssistantIndicatorMatch[] = [];
  let places: AssistantPlaceMatch[] = [];

  if (codes.length > 0) {
    const placeholders = codes.map(() => '?').join(',');
    const rows = db
      .prepare(`
        SELECT i.territory_code, t.name as territory_name, i.category, i.label,
               i.value_text, i.unit, i.year, i.is_demo, i.limits,
               s.id as source_id, s.name as source_name, s.producer, s.url as source_url, s.reference_year
        FROM indicators i
        JOIN territories t ON t.code = i.territory_code
        JOIN sources s ON s.id = i.source_id
        WHERE i.territory_code IN (${placeholders})
      `)
      .all(...codes) as Array<
      Omit<AssistantIndicatorMatch, 'is_demo'> & {
        is_demo: number;
        source_id: string;
        producer: string;
        reference_year: string;
      }
    >;

    indicators = rows.map((r) => ({
      territory_code: r.territory_code,
      territory_name: r.territory_name,
      category: r.category,
      label: r.label,
      value_text: r.value_text,
      unit: r.unit,
      year: r.year,
      is_demo: Boolean(r.is_demo),
      source_name: r.source_name,
      source_url: r.source_url,
      limits: r.limits
    }));

    places = db
      .prepare(`
        SELECT p.name, p.category, p.subcategory, p.region_name, p.territory_code, p.operational_status,
               s.name as source_name
        FROM places p
        JOIN sources s ON s.id = p.source_id
        WHERE p.territory_code IN (${placeholders})
        ORDER BY CASE WHEN p.category = 'chef_lieu' THEN 0 ELSE 1 END, p.name ASC
        LIMIT 24
      `)
      .all(...codes) as AssistantPlaceMatch[];
  }

  const sourcesMap = new Map<string, { id: string; name: string; producer: string; url: string; reference_year: string }>();
  const allSources = db.prepare('SELECT id, name, producer, url, reference_year FROM sources').all() as Array<{
    id: string;
    name: string;
    producer: string;
    url: string;
    reference_year: string;
  }>;

  for (const s of allSources) {
    if (
      indicators.some((ind) => ind.source_name === s.name) ||
      places.some((pl) => pl.source_name === s.name) ||
      s.id === 'src-inseed-rgph5'
    ) {
      sourcesMap.set(s.id, s);
    }
  }

  return {
    territories: selectedTerritories,
    indicators,
    places,
    sources: Array.from(sourcesMap.values())
  };
}

function buildFallbackGuidance(
  question: string,
  lang: string,
  topic: string | undefined,
  ctx: ReturnType<typeof retrieveGroundedContext>
): string {
  const lines: string[] = [];
  if (lang === 'en') {
    lines.push(
      `Here is the verified territorial context from AGNIGBAN IA (${ctx.territories.length} territory/territories identified) to help answer your question:`
    );
  } else {
    lines.push(
      `Voici les repères territoriaux vérifiés d’AGNIGBAN IA (${ctx.territories.length} territoire(s) identifié(s)) pour éclairer votre question ou inquiétude :`
    );
  }

  for (const t of ctx.territories) {
    lines.push(
      `• ${t.name} (${t.type === 'region' ? 'Région' : 'Préfecture'}, chef-lieu : ${t.chef_lieu}, rattachement : ${t.region_name}) — Population RGPH-5 (${t.data_year}) : ${t.population_total.toLocaleString('fr-FR')} hab. | Électricité : ${t.electricity_access_pct !== null ? `~${t.electricity_access_pct}%` : 'Donnée non disponible'} (${t.electricity_scope}).`
    );
  }

  if (ctx.places.length > 0) {
    const samplePlaces = ctx.places.slice(0, 5).map((p) => `${p.name} (${p.subcategory})`).join(', ');
    lines.push(
      lang === 'en'
        ? `\nDocumented local facilities in this scope: ${samplePlaces}.`
        : `\nInfrastructures et points d’appui répertoriés : ${samplePlaces}.`
    );
  }

  const demoCount = ctx.indicators.filter((i) => i.is_demo).length;
  if (demoCount > 0) {
    lines.push(
      `\nNote méthodologique : ${demoCount} indicateur(s) (ex. FSI/FRI) sont explicitement marqués « DÉMONSTRATION — valeur fictive » et ne constituent pas des statistiques officielles.`
    );
  }

  lines.push(
    lang === 'en'
      ? `\nNext step: You can open the full territory sheet, use the Comparator (up to 4 territories), or ask a follow-up question about "${topic || question.slice(0, 60)}".`
      : `\nPiste d’accompagnement : Ouvrez la fiche détaillée d’un territoire ci-dessous pour consulter le profil radar des vulnérabilités, lancez une comparaison (jusqu’à 4 territoires) ou posez une question de suivi.`
  );

  return lines.join('\n');
}

export async function askTerritorialAssistant(
  db: Database.Database,
  question: string,
  territoryCode?: string,
  lang: string = 'fr',
  history: ChatTurn[] = [],
  topic?: string
): Promise<AssistantResponse> {
  const startedAt = Date.now();
  const settings = getAiSettings(db);
  const ctx = settings.rag_enabled
    ? retrieveGroundedContext(db, question, territoryCode, history)
    : { territories: [], indicators: [], places: [], sources: [] };
  const fallbackAnswer = buildFallbackGuidance(question, lang, topic, ctx);

  if (!settings.enabled) {
    const notice =
      settings.custom_notice ||
      (lang === 'en'
        ? 'Conversational AI has been temporarily paused by the platform administrator. Showing verified structured territorial records.'
        : 'Le moteur IA conversationnel a été temporairement mis en pause par l’administrateur. Affichage des données territoriales structurées vérifiées.');
    logAiEvent(db, question, 'disabled_by_admin', settings.model, lang, true, Date.now() - startedAt);
    return {
      mode: 'structured_search',
      aiConnected: false,
      notice,
      answer: fallbackAnswer,
      territories: ctx.territories,
      indicators: ctx.indicators.slice(0, 18),
      places: ctx.places.slice(0, 12),
      sources: ctx.sources
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  const hasRealKey = Boolean(apiKey && apiKey.trim() !== '' && apiKey !== 'MY_GEMINI_API_KEY');
  const activeModel = (ALLOWED_GEMINI_MODELS as readonly string[]).includes(settings.model)
    ? settings.model
    : 'gemini-4-hydrogen';

  if (!hasRealKey) {
    logAiEvent(db, question, 'structured_search', activeModel, lang, true, Date.now() - startedAt);
    return {
      mode: 'structured_search',
      aiConnected: false,
      notice:
        settings.custom_notice ||
        (lang === 'en'
          ? 'Live conversational AI engine is not connected (no GEMINI_API_KEY configured). Showing verified structured database guidance without AI simulation.'
          : 'Le moteur conversationnel Gemini n’est pas encore connecté (clé API absente). Affichage transparent d’un accompagnement structuré basé uniquement sur les données documentées, sans simulation d’intelligence artificielle.'),
      answer: fallbackAnswer,
      territories: ctx.territories,
      indicators: ctx.indicators.slice(0, 18),
      places: ctx.places.slice(0, 12),
      sources: ctx.sources
    };
  }

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build'
        }
      }
    });

    const groundedPayload = JSON.stringify(
      {
        topic: topic || 'general',
        territories: ctx.territories,
        indicators: ctx.indicators.slice(0, 24),
        places: ctx.places.slice(0, 14),
        sources: ctx.sources
      },
      null,
      2
    );

    const langDirective =
      lang === 'en'
        ? 'Respond in warm, clear, factual English.'
        : lang === 'ee'
          ? 'Respond primarily in French with warm clarity and key territorial terms explained, noting that Ewe territorial terminology remains to be validated by fluent speakers.'
          : 'Réponds en français chaleureux, clair, structuré et rigoureux.';

    const systemInstruction = `Tu es AGNIGBAN IA, l'assistant conversationnel bienveillant et rigoureux de la plateforme d'intelligence territoriale du Togo.
Tu aides des citoyens, élèves, étudiants, chercheurs, ONG, entrepreneurs et collectivités à poser leurs questions, exprimer leurs inquiétudes (inondations, accès à l'électricité, santé, éducation, agriculture, vulnérabilités, orientation) et à être guidés concrètement sur les territoires du Togo.
Ton administratif configuré : ${settings.system_tone}.

RÈGLES ABSOLUES :
1. Sois empathique, à l'écoute et pédagogique : rassure lorsque c'est pertinent, propose des pistes d'orientation ou de vérification concrètes (ex. consulter la carte interactive, le comparateur jusqu'à 4 territoires, la fiche radar d'un territoire ou les exports CSV/PDF).
2. Pour toute donnée chiffrée, infrastructure, date ou coordonnée sur le Togo, appuie-toi EXCLUSIVEMENT sur le contexte JSON vérifié fourni (ou sur les tours précédents de la discussion).
3. N'invente JAMAIS de statistiques, de dates, de sources ou de coordonnées.
4. Si une donnée demandée est absente ou marquée "Donnée non disponible", dis explicitement « Donnée non disponible » et explique ce qui existe à l'échelle supérieure ou dans le socle documenté.
5. Si tu mentionnes un indicateur où "is_demo": true, indique obligatoirement « DÉMONSTRATION — valeur fictive ».
6. Cite systématiquement les producteurs (INSEED, DGSCN, CEET, etc.), années et limites méthodologiques lorsque tu cites des indicateurs.
7. ${langDirective}`;

    const maxTurns = Math.min(Math.max(settings.max_history_turns || 12, 2), 20);
    const formattedHistory: Content[] = history
      .filter((turn) => turn.text.trim().length > 0)
      .slice(-maxTurns)
      .map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }]
      }));

    const chat = ai.chats.create({
      model: activeModel,
      history: formattedHistory,
      config: {
        systemInstruction
      }
    });

    const userMessage = `Message / question / inquiétude de l'utilisateur : ${question}

Contexte territorial vérifié (base SQLite AGNIGBAN IA) pour ce tour :
${groundedPayload}`;

    const response = await chat.sendMessage({ message: userMessage });
    const text = (response.text || '').trim();

    if (!text) {
      logAiEvent(db, question, 'structured_search', activeModel, lang, false, Date.now() - startedAt, 'Empty model response');
      return {
        mode: 'structured_search',
        aiConnected: false,
        notice: 'Réponse vide du modèle ; repli sur les résultats structurés vérifiés.',
        answer: fallbackAnswer,
        territories: ctx.territories,
        indicators: ctx.indicators.slice(0, 18),
        places: ctx.places.slice(0, 12),
        sources: ctx.sources
      };
    }

    logAiEvent(db, question, 'rag_ai', activeModel, lang, true, Date.now() - startedAt);
    return {
      mode: 'rag_ai',
      aiConnected: true,
      notice: settings.custom_notice || undefined,
      answer: text,
      territories: ctx.territories,
      indicators: ctx.indicators.slice(0, 18),
      places: ctx.places.slice(0, 12),
      sources: ctx.sources
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : 'Erreur de connexion au service Gemini';
    logAiEvent(db, question, 'structured_search', activeModel, lang, false, Date.now() - startedAt, errMsg);
    return {
      mode: 'structured_search',
      aiConnected: false,
      notice: `Le modèle conversationnel n'a pas pu répondre (${errMsg}). Affichage des résultats structurés de la base documentée.`,
      answer: fallbackAnswer,
      territories: ctx.territories,
      indicators: ctx.indicators.slice(0, 18),
      places: ctx.places.slice(0, 12),
      sources: ctx.sources
    };
  }
}
