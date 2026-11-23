import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import {
  SOURCES_SEED,
  TERRITORIES_SEED,
  PLACES_SEED,
  buildIndicatorsSeed
} from './seedData.ts';
import { applyPortalSnapshotToDb, loadPortalSnapshotFromDisk } from './portalSync.ts';

let dbInstance: Database.Database | null = null;

export function getDb(customPath?: string): Database.Database {
  if (dbInstance && !customPath) {
    return dbInstance;
  }

  const dbPath = customPath || process.env.SQLITE_DB_PATH || path.resolve(process.cwd(), 'data', 'agnigban.db');
  const dir = path.dirname(dbPath);
  if (dbPath !== ':memory:' && !fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }

  const db = new Database(dbPath);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');

  initSchema(db);
  seedDatabaseIfEmpty(db);
  seedPlatformConfigIfEmpty(db);
  ensureOfficialPortalSnapshotApplied(db);

  if (!customPath) {
    dbInstance = db;
  }
  return db;
}

export function ensureOfficialPortalSnapshotApplied(db: Database.Database): void {
  const alreadySynced = db
    .prepare("SELECT 1 FROM sources WHERE id = 'src-opendata-bepc' LIMIT 1")
    .get();
  const hasSyncedPlaces = db
    .prepare("SELECT 1 FROM places WHERE status_source LIKE '%(sync officiel)%' LIMIT 1")
    .get();
  if (alreadySynced && hasSyncedPlaces) {
    return;
  }
  const snapshot = loadPortalSnapshotFromDisk();
  if (snapshot) {
    applyPortalSnapshotToDb(db, snapshot);
  }
}

function ensureColumn(db: Database.Database, table: string, column: string, definition: string): void {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

export function initSchema(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      profession TEXT NOT NULL,
      preferred_lang TEXT NOT NULL DEFAULT 'fr',
      role TEXT NOT NULL DEFAULT 'user',
      is_active INTEGER NOT NULL DEFAULT 1,
      last_login_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS password_resets (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sources (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      producer TEXT NOT NULL,
      url TEXT NOT NULL,
      published_date TEXT NOT NULL,
      reference_year TEXT NOT NULL,
      license TEXT NOT NULL,
      coverage TEXT NOT NULL,
      limits TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS territories (
      code TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('region', 'prefecture')),
      region_code TEXT NOT NULL,
      region_name TEXT NOT NULL,
      chef_lieu TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      population_total INTEGER NOT NULL,
      population_male INTEGER,
      population_female INTEGER,
      area_km2 REAL,
      electricity_access_pct REAL,
      electricity_scope TEXT NOT NULL,
      geojson_shape_name TEXT,
      data_year TEXT NOT NULL,
      data_limits TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_territories_type ON territories(type);
    CREATE INDEX IF NOT EXISTS idx_territories_region ON territories(region_code);
    CREATE INDEX IF NOT EXISTS idx_territories_name ON territories(name);

    CREATE TABLE IF NOT EXISTS indicators (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      territory_code TEXT NOT NULL REFERENCES territories(code) ON DELETE CASCADE,
      category TEXT NOT NULL,
      key TEXT NOT NULL,
      label TEXT NOT NULL,
      value_numeric REAL,
      value_text TEXT,
      unit TEXT NOT NULL,
      year TEXT NOT NULL,
      source_id TEXT NOT NULL REFERENCES sources(id),
      is_demo INTEGER NOT NULL DEFAULT 0,
      limits TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_indicators_territory ON indicators(territory_code);
    CREATE INDEX IF NOT EXISTS idx_indicators_category ON indicators(category);

    CREATE TABLE IF NOT EXISTS places (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      subcategory TEXT NOT NULL,
      territory_code TEXT NOT NULL REFERENCES territories(code) ON DELETE CASCADE,
      region_name TEXT NOT NULL,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      operational_status TEXT NOT NULL,
      status_source TEXT NOT NULL,
      is_demo INTEGER NOT NULL DEFAULT 0,
      source_id TEXT NOT NULL REFERENCES sources(id)
    );
    CREATE INDEX IF NOT EXISTS idx_places_coords ON places(lat, lng);
    CREATE INDEX IF NOT EXISTS idx_places_category ON places(category);
    CREATE INDEX IF NOT EXISTS idx_places_territory ON places(territory_code);

    CREATE TABLE IF NOT EXISTS favorites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      territory_code TEXT NOT NULL REFERENCES territories(code) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(user_id, territory_code)
    );
    CREATE INDEX IF NOT EXISTS idx_favorites_user ON favorites(user_id);

    CREATE TABLE IF NOT EXISTS search_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      query TEXT NOT NULL,
      territory_code TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_history_user ON search_history(user_id, created_at DESC);

    -- ==========================================
    -- CONTROL CENTER & VOICE ADMIN TABLES
    -- ==========================================
    CREATE TABLE IF NOT EXISTS datasets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('csv', 'geojson', 'indicator_batch')),
      category TEXT NOT NULL,
      source_name TEXT NOT NULL,
      source_url TEXT NOT NULL DEFAULT '',
      reference_year TEXT NOT NULL,
      license TEXT NOT NULL DEFAULT 'Open Data',
      limits TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'validated', 'published', 'archived')),
      validation_report TEXT NOT NULL DEFAULT '{}',
      row_count INTEGER NOT NULL DEFAULT 0,
      raw_payload TEXT NOT NULL,
      current_version INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      published_at TEXT
    );

    CREATE TABLE IF NOT EXISTS dataset_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dataset_id INTEGER NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
      version_number INTEGER NOT NULL,
      raw_payload TEXT NOT NULL,
      metadata_json TEXT NOT NULL,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS map_layers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      layer_type TEXT NOT NULL CHECK(layer_type IN ('boundary', 'choropleth', 'markers', 'geojson_overlay')),
      color TEXT NOT NULL DEFAULT '#059669',
      symbol TEXT NOT NULL DEFAULT 'map-pin',
      is_visible INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      display_order INTEGER NOT NULL DEFAULT 1,
      source_name TEXT NOT NULL DEFAULT 'AGNIGBAN IA',
      geojson_payload TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS design_settings (
      key TEXT PRIMARY KEY CHECK(key IN ('draft', 'published')),
      config_json TEXT NOT NULL,
      updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS design_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      config_json TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version_number TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      new_features TEXT NOT NULL,
      fixes TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'published' CHECK(status IN ('draft', 'published', 'archived')),
      release_date TEXT NOT NULL DEFAULT (date('now')),
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('new_feature', 'major_update', 'maintenance', 'bug_fix', 'new_data_source')),
      is_published INTEGER NOT NULL DEFAULT 1,
      scheduled_at TEXT,
      expires_at TEXT,
      created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS voice_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      enabled INTEGER NOT NULL DEFAULT 1,
      wake_phrase TEXT NOT NULL DEFAULT 'AGNIGBAN IA',
      greeting_text TEXT NOT NULL DEFAULT 'AGNIGBAN IA est à votre écoute. Que souhaitez-vous faire ?',
      default_speed REAL NOT NULL DEFAULT 1.0,
      auto_read_replies INTEGER NOT NULL DEFAULT 1,
      default_lang TEXT NOT NULL DEFAULT 'fr',
      privacy_no_audio_storage INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS voice_intents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      intent_key TEXT NOT NULL UNIQUE,
      label TEXT NOT NULL,
      keywords_csv TEXT NOT NULL,
      action_type TEXT NOT NULL,
      target_route TEXT,
      target_category TEXT,
      response_template TEXT NOT NULL,
      requires_confirmation INTEGER NOT NULL DEFAULT 0,
      enabled INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS voice_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      transcript_preview TEXT NOT NULL,
      detected_intent TEXT NOT NULL,
      lang TEXT NOT NULL DEFAULT 'fr',
      success INTEGER NOT NULL DEFAULT 1,
      error_message TEXT,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_settings (
      id INTEGER PRIMARY KEY CHECK(id = 1),
      enabled INTEGER NOT NULL DEFAULT 1,
      provider TEXT NOT NULL DEFAULT 'gemini',
      model TEXT NOT NULL DEFAULT 'gemini-4-hydrogen',
      max_history_turns INTEGER NOT NULL DEFAULT 12,
      rate_limit_per_min INTEGER NOT NULL DEFAULT 20,
      rag_enabled INTEGER NOT NULL DEFAULT 1,
      system_tone TEXT NOT NULL DEFAULT 'bienveillant_rigoureux',
      custom_notice TEXT NOT NULL DEFAULT '',
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS ai_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      question_preview TEXT NOT NULL,
      mode TEXT NOT NULL,
      model TEXT NOT NULL,
      lang TEXT NOT NULL DEFAULT 'fr',
      success INTEGER NOT NULL DEFAULT 1,
      error_message TEXT,
      latency_ms INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      actor_user_id INTEGER,
      actor_email TEXT NOT NULL DEFAULT 'system',
      actor_role TEXT NOT NULL DEFAULT 'system',
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL DEFAULT '',
      result TEXT NOT NULL CHECK(result IN ('success', 'denied', 'error')),
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs(created_at DESC);
  `);

  // Idempotent migrations for pre-existing databases
  ensureColumn(db, 'users', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
  ensureColumn(db, 'users', 'last_login_at', 'TEXT');
}

export const DEFAULT_DESIGN_CONFIG = {
  site_name: 'AGNIGBAN IA',
  slogan: 'Comprendre chaque territoire. Mieux anticiper ses vulnérabilités.',
  logo_url: '/src/assets/images/agnigban_ia_logo_1795388531793.jpg',
  primary_color: '#047857',
  secondary_color: '#f59e0b',
  button_color: '#059669',
  bg_overlay_opacity: 0.2,
  font_family: 'Plus Jakarta Sans',
  banner_enabled: false,
  banner_text: 'Nouveau : Assistant vocal AGNIGBAN IA VOICE disponible sur la plateforme.',
  footer_text: 'AGNIGBAN IA — Intelligence Territoriale du Togo · Données sourcées et vérifiables.',
  default_theme: 'dark' as 'dark' | 'light',
  nav_labels: {
    map: 'Carte',
    territories: 'Territoires',
    compare: 'Comparateur',
    assistant: 'Assistant',
    sources: 'Sources'
  }
};

export function seedPlatformConfigIfEmpty(db: Database.Database): void {
  const layerCount = (db.prepare('SELECT COUNT(*) as cnt FROM map_layers').get() as { cnt: number }).cnt;
  if (layerCount === 0) {
    const insertLayer = db.prepare(`
      INSERT INTO map_layers (id, name, description, category, layer_type, color, symbol, is_visible, is_active, display_order, source_name)
      VALUES (@id, @name, @description, @category, @layer_type, @color, @symbol, @is_visible, @is_active, @display_order, @source_name)
    `);
    const layers = [
      {
        id: 'layer-adm1',
        name: 'Limites Régionales (ADM1)',
        description: 'Découpage officiel des 5 régions + Grand Lomé (geoBoundaries / OSM).',
        category: 'administratif',
        layer_type: 'boundary',
        color: '#059669',
        symbol: 'layers',
        is_visible: 1,
        is_active: 1,
        display_order: 1,
        source_name: 'geoBoundaries / OSM'
      },
      {
        id: 'layer-adm2',
        name: 'Limites Préfectorales (ADM2)',
        description: '39 préfectures du Togo pour l’exploration territoriale fine.',
        category: 'administratif',
        layer_type: 'boundary',
        color: '#10b981',
        symbol: 'grid',
        is_visible: 1,
        is_active: 1,
        display_order: 2,
        source_name: 'geoBoundaries / OSM'
      },
      {
        id: 'layer-chef-lieu',
        name: 'Chefs-lieux administratifs',
        description: 'Chefs-lieux de régions et de préfectures.',
        category: 'chef_lieu',
        layer_type: 'markers',
        color: '#047857',
        symbol: 'landmark',
        is_visible: 1,
        is_active: 1,
        display_order: 3,
        source_name: 'DGSCN / OpenStreetMap'
      },
      {
        id: 'layer-sante',
        name: 'Établissements de santé',
        description: 'CHU, CHR, CHP et centres de santé répertoriés.',
        category: 'sante',
        layer_type: 'markers',
        color: '#dc2626',
        symbol: 'heart-pulse',
        is_visible: 1,
        is_active: 1,
        display_order: 4,
        source_name: 'Ministère de la Santé / OSM'
      },
      {
        id: 'layer-education',
        name: 'Établissements scolaires & universitaires',
        description: 'Universités publiques, lycées et centres éducatifs documentés.',
        category: 'education',
        layer_type: 'markers',
        color: '#2563eb',
        symbol: 'graduation-cap',
        is_visible: 1,
        is_active: 1,
        display_order: 5,
        source_name: 'MEPSTA / MESR / OSM'
      },
      {
        id: 'layer-marche',
        name: 'Marchés & pôles économiques',
        description: 'Grands marchés locaux et carrefours commerciaux.',
        category: 'marche',
        layer_type: 'markers',
        color: '#d97706',
        symbol: 'store',
        is_visible: 1,
        is_active: 1,
        display_order: 6,
        source_name: 'OpenStreetMap / Données locales'
      },
      {
        id: 'layer-energie',
        name: 'Infrastructures énergétiques',
        description: 'Barrages, centrales et postes électriques documentés.',
        category: 'energie',
        layer_type: 'markers',
        color: '#7c3aed',
        symbol: 'zap',
        is_visible: 1,
        is_active: 1,
        display_order: 7,
        source_name: 'CEET / AT2ER'
      },
      {
        id: 'layer-infrastructure',
        name: 'Infrastructures & logistique',
        description: 'Ports, aéroports et nœuds de transport majeurs.',
        category: 'infrastructure',
        layer_type: 'markers',
        color: '#0f766e',
        symbol: 'building',
        is_visible: 1,
        is_active: 1,
        display_order: 8,
        source_name: 'OpenStreetMap / Port Autonome'
      }
    ];
    for (const l of layers) insertLayer.run(l);
  }

  const designCount = (db.prepare('SELECT COUNT(*) as cnt FROM design_settings').get() as { cnt: number }).cnt;
  if (designCount === 0) {
    const json = JSON.stringify(DEFAULT_DESIGN_CONFIG);
    db.prepare('INSERT INTO design_settings (key, config_json) VALUES (?, ?)').run('draft', json);
    db.prepare('INSERT INTO design_settings (key, config_json) VALUES (?, ?)').run('published', json);
    db.prepare('INSERT INTO design_versions (config_json, note) VALUES (?, ?)').run(json, 'Configuration initiale Terre Vert');
  }

  const voiceCount = (db.prepare('SELECT COUNT(*) as cnt FROM voice_settings').get() as { cnt: number }).cnt;
  if (voiceCount === 0) {
    db.prepare(`
      INSERT INTO voice_settings (id, enabled, wake_phrase, greeting_text, default_speed, auto_read_replies, default_lang, privacy_no_audio_storage)
      VALUES (1, 1, 'AGNIGBAN IA', 'AGNIGBAN IA est à votre écoute. Que souhaitez-vous faire ?', 1.0, 1, 'fr', 1)
    `).run();
  }

  const intentCount = (db.prepare('SELECT COUNT(*) as cnt FROM voice_intents').get() as { cnt: number }).cnt;
  if (intentCount === 0) {
    const insertIntent = db.prepare(`
      INSERT INTO voice_intents (intent_key, label, keywords_csv, action_type, target_route, target_category, response_template, requires_confirmation, enabled)
      VALUES (@intent_key, @label, @keywords_csv, @action_type, @target_route, @target_category, @response_template, @requires_confirmation, @enabled)
    `);
    const intents = [
      {
        intent_key: 'navigate_map',
        label: 'Ouvrir la carte interactive',
        keywords_csv: 'carte,map,explorer la carte,retour carte',
        action_type: 'navigate',
        target_route: '/',
        target_category: null,
        response_template: 'Ouverture de la carte interactive du Togo.',
        requires_confirmation: 0,
        enabled: 1
      },
      {
        intent_key: 'navigate_compare',
        label: 'Comparer des territoires',
        keywords_csv: 'comparer,comparateur,versus,difference entre',
        action_type: 'compare',
        target_route: '/comparateur',
        target_category: null,
        response_template: 'Ouverture du comparateur territorial.',
        requires_confirmation: 0,
        enabled: 1
      },
      {
        intent_key: 'navigate_assistant',
        label: 'Ouvrir l’assistant IA',
        keywords_csv: 'assistant,discuter,chat,poser une question',
        action_type: 'navigate',
        target_route: '/assistant',
        target_category: null,
        response_template: 'Ouverture de l’assistant conversationnel AGNIGBAN IA.',
        requires_confirmation: 0,
        enabled: 1
      },
      {
        intent_key: 'navigate_sources',
        label: 'Consulter les sources',
        keywords_csv: 'source,sources,methodologie,donnees officielles',
        action_type: 'navigate',
        target_route: '/sources',
        target_category: null,
        response_template: 'Ouverture du catalogue des sources et limites méthodologiques.',
        requires_confirmation: 0,
        enabled: 1
      }
    ];
    for (const item of intents) insertIntent.run(item);
  }

  // Ensure no public voice shortcut or changelog exposes admin routes
  db.prepare("DELETE FROM voice_intents WHERE intent_key = 'navigate_admin' OR target_route = '/admin'").run();
  db.prepare(`
    UPDATE app_versions
    SET title = 'AGNIGBAN IA VOICE & Cartographie Territoriale',
        new_features = 'Ajout de l’assistant vocal intelligent AGNIGBAN IA VOICE (activation vocale autorisée, NLU multi-étapes, guidage carte et zones colorées).'
    WHERE version_number = '2.0.0' AND (title LIKE '%Control Center%' OR new_features LIKE '%Centre de Contrôle%')
  `).run();

  const aiCount = (db.prepare('SELECT COUNT(*) as cnt FROM ai_settings').get() as { cnt: number }).cnt;
  if (aiCount === 0) {
    db.prepare(`
      INSERT INTO ai_settings (id, enabled, provider, model, max_history_turns, rate_limit_per_min, rag_enabled, system_tone, custom_notice)
      VALUES (1, 1, 'gemini', 'gemini-4-hydrogen', 12, 20, 1, 'bienveillant_rigoureux', '')
    `).run();
  }

  const versionCount = (db.prepare('SELECT COUNT(*) as cnt FROM app_versions').get() as { cnt: number }).cnt;
  if (versionCount === 0) {
    db.prepare(`
      INSERT INTO app_versions (version_number, title, new_features, fixes, status, release_date)
      VALUES
        ('2.0.0', 'AGNIGBAN IA VOICE & Cartographie Territoriale', 'Ajout de l’assistant vocal intelligent AGNIGBAN IA VOICE (activation vocale autorisée, NLU multi-étapes, guidage carte et zones colorées).', 'Amélioration du basculement Google Maps / OpenStreetMap et durcissement sécurité.', 'published', date('now')),
        ('1.0.0', 'Socle Territorial du Togo (Togo Data Challenge)', 'Carte interactive double moteur, fiches territoriales RGPH-5 avec RadarChart, comparateur jusqu’à 4 territoires, assistant RAG Gemini et exports CSV/PDF.', 'Initialisation de la base documentée.', 'published', '2025-02-01')
    `).run();
  }

  const announcementCount = (db.prepare('SELECT COUNT(*) as cnt FROM announcements').get() as { cnt: number }).cnt;
  if (announcementCount === 0) {
    db.prepare(`
      INSERT INTO announcements (title, message, category, is_published)
      VALUES (
        'AGNIGBAN IA VOICE est disponible',
        'Activez le microphone depuis le bouton « AGNIGBAN IA VOICE » ou dites « AGNIGBAN IA » pour naviguer, zoomer sur la carte et comparer les territoires à la voix.',
        'new_feature',
        1
      )
    `).run();
  }
}

export function seedDatabaseIfEmpty(db: Database.Database, forceReseed = false): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM territories').get() as { cnt: number };
  if (countRow.cnt > 0 && !forceReseed) {
    return;
  }

  const runSeed = db.transaction(() => {
    if (forceReseed) {
      db.prepare('DELETE FROM places').run();
      db.prepare('DELETE FROM indicators').run();
      db.prepare('DELETE FROM territories').run();
      db.prepare('DELETE FROM sources').run();
    }

    const insertSource = db.prepare(`
      INSERT OR REPLACE INTO sources (id, name, producer, url, published_date, reference_year, license, coverage, limits)
      VALUES (@id, @name, @producer, @url, @published_date, @reference_year, @license, @coverage, @limits)
    `);
    for (const src of SOURCES_SEED) {
      insertSource.run(src);
    }

    const insertTerritory = db.prepare(`
      INSERT OR REPLACE INTO territories (
        code, name, type, region_code, region_name, chef_lieu, lat, lng,
        population_total, population_male, population_female, area_km2,
        electricity_access_pct, electricity_scope, geojson_shape_name, data_year, data_limits
      )
      VALUES (
        @code, @name, @type, @region_code, @region_name, @chef_lieu, @lat, @lng,
        @population_total, @population_male, @population_female, @area_km2,
        @electricity_access_pct, @electricity_scope, @geojson_shape_name, @data_year, @data_limits
      )
    `);
    for (const t of TERRITORIES_SEED) {
      insertTerritory.run(t);
    }

    const insertIndicator = db.prepare(`
      INSERT INTO indicators (
        territory_code, category, key, label, value_numeric, value_text,
        unit, year, source_id, is_demo, limits
      )
      VALUES (
        @territory_code, @category, @key, @label, @value_numeric, @value_text,
        @unit, @year, @source_id, @is_demo, @limits
      )
    `);
    const indicators = buildIndicatorsSeed();
    for (const ind of indicators) {
      insertIndicator.run({
        ...ind,
        is_demo: ind.is_demo ? 1 : 0
      });
    }

    const insertPlace = db.prepare(`
      INSERT INTO places (
        name, category, subcategory, territory_code, region_name,
        lat, lng, operational_status, status_source, is_demo, source_id
      )
      VALUES (
        @name, @category, @subcategory, @territory_code, @region_name,
        @lat, @lng, @operational_status, @status_source, @is_demo, @source_id
      )
    `);
    for (const p of PLACES_SEED) {
      insertPlace.run({
        ...p,
        is_demo: p.is_demo ? 1 : 0
      });
    }
  });

  runSeed();
}
