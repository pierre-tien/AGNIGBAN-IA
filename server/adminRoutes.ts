import crypto from 'crypto';
import type express from 'express';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import {
  ALL_USER_ROLES,
  ALLOWED_PROFESSIONS,
  generateSessionToken,
  hashPassword,
  isAdminRole,
  isSafeUrl,
  logAudit,
  requireRole,
  stripUnsafeHtml,
  type AuthenticatedRequest
} from './auth.ts';
import { DEFAULT_DESIGN_CONFIG } from './db.ts';
import { ALLOWED_GEMINI_MODELS, askTerritorialAssistant, getAiSettings } from './assistant.ts';
import { getVoiceSettings, processVoiceCommand, transcribeAudioClip } from './voice.ts';
import {
  applyPortalSnapshotToDb,
  collectOfficialTogoPortals,
  savePortalSnapshotToDisk
} from './portalSync.ts';

function validateDatasetPayload(
  format: 'csv' | 'geojson' | 'indicator_batch',
  rawPayload: string
): { valid: boolean; rowCount: number; columns?: string[]; errors: string[]; warnings: string[] } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const trimmed = rawPayload.trim();

  if (!trimmed) {
    return { valid: false, rowCount: 0, errors: ['Le contenu du jeu de données est vide.'], warnings };
  }

  if (format === 'geojson') {
    try {
      const parsed = JSON.parse(trimmed) as {
        type?: string;
        features?: Array<{ type?: string; geometry?: { type?: string; coordinates?: unknown }; properties?: unknown }>;
      };
      if (parsed.type !== 'FeatureCollection') {
        errors.push('Le GeoJSON doit avoir "type": "FeatureCollection".');
      }
      if (!Array.isArray(parsed.features) || parsed.features.length === 0) {
        errors.push('Le GeoJSON doit contenir un tableau non vide "features".');
      } else {
        let invalidGeom = 0;
        for (const f of parsed.features) {
          if (!f.geometry || !f.geometry.type || !f.geometry.coordinates) {
            invalidGeom++;
          }
        }
        if (invalidGeom > 0) {
          errors.push(`${invalidGeom} entité(s) GeoJSON n’ont pas de géométrie ou de coordonnées valides.`);
        }
        return {
          valid: errors.length === 0,
          rowCount: parsed.features.length,
          errors,
          warnings
        };
      }
    } catch {
      errors.push('JSON invalide : impossible de parser le fichier GeoJSON.');
    }
    return { valid: false, rowCount: 0, errors, warnings };
  }

  // CSV or indicator_batch
  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    errors.push('Le fichier CSV doit contenir une ligne d’en-tête et au moins une ligne de données.');
    return { valid: false, rowCount: 0, errors, warnings };
  }

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const headers = lines[0].split(delimiter).map((h) => h.trim().replace(/^"|"$/g, ''));
  if (headers.length < 2) {
    errors.push('Impossible de détecter au moins 2 colonnes séparées par ";" ou ",".');
  }

  let mismatched = 0;
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i].split(delimiter);
    if (cells.length !== headers.length) {
      mismatched++;
    }
  }
  if (mismatched > 0) {
    errors.push(`${mismatched} ligne(s) ont un nombre de colonnes différent de l’en-tête (${headers.length}).`);
  }

  if (format === 'indicator_batch') {
    const lowerHeaders = headers.map((h) => h.toLowerCase());
    for (const reqCol of ['territory_code', 'category', 'label']) {
      if (!lowerHeaders.includes(reqCol)) {
        errors.push(`Colonne obligatoire manquante pour un lot d’indicateurs : "${reqCol}".`);
      }
    }
  }

  if (lines.length > 5000) {
    warnings.push('Jeu de données volumineux (> 5000 lignes) : vérifiez les performances d’affichage.');
  }

  return {
    valid: errors.length === 0,
    rowCount: Math.max(lines.length - 1, 0),
    columns: headers,
    errors,
    warnings
  };
}

const hexColorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Couleur hexadécimale attendue (ex. #047857)');

const designConfigSchema = z.object({
  site_name: z.string().trim().min(2).max(60),
  slogan: z.string().trim().min(4).max(200),
  logo_url: z.string().trim().max(300).refine(isSafeUrl, 'URL de logo non autorisée'),
  primary_color: hexColorSchema,
  secondary_color: hexColorSchema,
  button_color: hexColorSchema,
  bg_overlay_opacity: z.number().min(0.04).max(0.65),
  font_family: z.enum(['Plus Jakarta Sans', 'Inter', 'Space Grotesk', 'IBM Plex Sans']),
  banner_enabled: z.boolean(),
  banner_text: z.string().trim().max(240),
  footer_text: z.string().trim().max(240),
  default_theme: z.enum(['dark', 'light']),
  nav_labels: z.object({
    map: z.string().trim().min(1).max(30),
    territories: z.string().trim().min(1).max(30),
    compare: z.string().trim().min(1).max(30),
    assistant: z.string().trim().min(1).max(30),
    sources: z.string().trim().min(1).max(30)
  })
});

function sanitizeDesignConfig(input: z.infer<typeof designConfigSchema>) {
  return {
    ...input,
    site_name: stripUnsafeHtml(input.site_name),
    slogan: stripUnsafeHtml(input.slogan),
    banner_text: stripUnsafeHtml(input.banner_text),
    footer_text: stripUnsafeHtml(input.footer_text),
    nav_labels: {
      map: stripUnsafeHtml(input.nav_labels.map),
      territories: stripUnsafeHtml(input.nav_labels.territories),
      compare: stripUnsafeHtml(input.nav_labels.compare),
      assistant: stripUnsafeHtml(input.nav_labels.assistant),
      sources: stripUnsafeHtml(input.nav_labels.sources)
    }
  };
}

export function registerVoiceAndAdminRoutes(
  app: express.Express,
  db: Database.Database,
  requireAuth: express.RequestHandler,
  rateLimiter: express.RequestHandler
): void {
  // ==========================================
  // PUBLIC PLATFORM CONFIG, LAYERS, ANNOUNCEMENTS & VERSIONS
  // ==========================================
  app.get('/api/public/config', (_req, res) => {
    const designRow = db.prepare("SELECT config_json, updated_at FROM design_settings WHERE key = 'published'").get() as
      | { config_json: string; updated_at: string }
      | undefined;
    const voiceSettings = getVoiceSettings(db);
    const aiSettings = getAiSettings(db);

    let design = DEFAULT_DESIGN_CONFIG;
    if (designRow) {
      try {
        design = { ...DEFAULT_DESIGN_CONFIG, ...JSON.parse(designRow.config_json) };
      } catch {
        design = DEFAULT_DESIGN_CONFIG;
      }
    }

    res.json({
      design,
      designUpdatedAt: designRow?.updated_at ?? null,
      voice: {
        enabled: Boolean(voiceSettings.enabled),
        wake_phrase: voiceSettings.wake_phrase,
        greeting_text: voiceSettings.greeting_text,
        default_speed: voiceSettings.default_speed,
        auto_read_replies: Boolean(voiceSettings.auto_read_replies),
        default_lang: voiceSettings.default_lang,
        privacy_no_audio_storage: Boolean(voiceSettings.privacy_no_audio_storage)
      },
      ai: {
        enabled: Boolean(aiSettings.enabled),
        model: aiSettings.model,
        rag_enabled: Boolean(aiSettings.rag_enabled),
        custom_notice: aiSettings.custom_notice
      }
    });
  });

  app.get('/api/public/map-layers', (_req, res) => {
    const layers = db
      .prepare('SELECT id, name, description, category, layer_type, color, symbol, is_visible, is_active, display_order, source_name, geojson_payload, updated_at FROM map_layers WHERE is_active = 1 ORDER BY display_order ASC, id ASC')
      .all();
    res.json({ layers });
  });

  app.get('/api/public/announcements', (_req, res) => {
    const nowIso = new Date().toISOString();
    const announcements = db
      .prepare(`
        SELECT id, title, message, category, created_at, expires_at
        FROM announcements
        WHERE is_published = 1
          AND (scheduled_at IS NULL OR scheduled_at = '' OR scheduled_at <= ?)
          AND (expires_at IS NULL OR expires_at = '' OR expires_at >= ?)
        ORDER BY created_at DESC
        LIMIT 20
      `)
      .all(nowIso, nowIso);
    res.json({ announcements });
  });

  app.get('/api/public/versions', (_req, res) => {
    const versions = db
      .prepare("SELECT id, version_number, title, new_features, fixes, release_date FROM app_versions WHERE status = 'published' ORDER BY release_date DESC, id DESC LIMIT 20")
      .all();
    res.json({ versions });
  });

  // ==========================================
  // AGNIGBAN IA VOICE PUBLIC ROUTES
  // ==========================================
  app.get('/api/voice/settings', (_req, res) => {
    const s = getVoiceSettings(db);
    res.json({
      enabled: Boolean(s.enabled),
      wake_phrase: s.wake_phrase,
      greeting_text: s.greeting_text,
      default_speed: s.default_speed,
      auto_read_replies: Boolean(s.auto_read_replies),
      default_lang: s.default_lang,
      privacy_no_audio_storage: Boolean(s.privacy_no_audio_storage)
    });
  });

  const voiceRequestSchema = z.object({
    transcript: z.string().trim().min(1).max(600),
    lang: z.enum(['fr', 'en', 'ee']).optional().default('fr'),
    currentRoute: z.string().trim().max(120).optional(),
    activeTerritoryCode: z.string().trim().max(32).optional(),
    skipLog: z.boolean().optional().default(false)
  });

  app.post('/api/voice/intent', rateLimiter, async (req, res) => {
    const parsed = voiceRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Transcription vocale invalide ou trop longue.' });
      return;
    }
    const result = await processVoiceCommand(db, parsed.data);
    res.json(result);
  });

  app.post('/api/voice/command', rateLimiter, async (req, res) => {
    const parsed = voiceRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Commande vocale invalide.' });
      return;
    }
    const result = await processVoiceCommand(db, parsed.data);
    res.json(result);
  });

  const transcribeSchema = z.object({
    audioBase64: z.string().min(16).max(5_000_000),
    mimeType: z
      .string()
      .trim()
      .regex(/^audio\/[a-z0-9.+-]+(?:;\s*codecs=[a-z0-9.,_-]+)?$/i, 'Type audio invalide'),
    lang: z.enum(['fr', 'en', 'ee']).optional().default('fr')
  });

  app.post('/api/voice/transcribe', rateLimiter, async (req, res) => {
    const parsed = transcribeSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Extrait audio invalide ou trop volumineux.' });
      return;
    }
    try {
      const result = await transcribeAudioClip(parsed.data);
      res.json(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur lors de la transcription audio.';
      res.status(502).json({ error: msg });
    }
  });

  app.post('/api/voice/feedback', rateLimiter, (req, res) => {
    const schema = z.object({
      intent: z.string().trim().min(1).max(80),
      helpful: z.boolean(),
      note: z.string().trim().max(240).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Retour invalide.' });
      return;
    }
    db.prepare(`
      INSERT INTO voice_logs (transcript_preview, detected_intent, lang, success, error_message, latency_ms)
      VALUES (?, ?, 'fr', ?, ?, 0)
    `).run(
      `[feedback] ${parsed.data.note || 'user-rating'}`,
      parsed.data.intent,
      parsed.data.helpful ? 1 : 0,
      parsed.data.helpful ? null : 'Utilisateur a signalé une compréhension incorrecte'
    );
    res.json({ ok: true });
  });

  // ==========================================
  // FIRST-RUN ADMIN BOOTSTRAP (SUPER_ADMIN CLAIM)
  // ==========================================
  app.get('/api/admin/bootstrap-status', (_req, res) => {
    const row = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number };
    const passcodeRequired = Boolean(process.env.ADMIN_BOOTSTRAP_PASSCODE && process.env.ADMIN_BOOTSTRAP_PASSCODE.trim().length > 0);
    res.json({
      hasSuperAdmin: row.cnt > 0,
      passcodeRequired
    });
  });

  app.post('/api/admin/bootstrap', rateLimiter, (req, res) => {
    const schema = z.object({
      email: z.string().trim().email().max(180),
      password: z.string().min(8).max(128),
      full_name: z.string().trim().min(2).max(120),
      profession: z.enum(ALLOWED_PROFESSIONS).optional().default('Administration publique'),
      passcode: z.string().max(128).optional()
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Veuillez renseigner un e-mail valide, un nom complet et un mot de passe (8 caractères min.).' });
      return;
    }

    const expectedPasscode = (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim();
    if (expectedPasscode) {
      const provided = (parsed.data.passcode || '').trim();
      const a = Buffer.from(provided);
      const b = Buffer.from(expectedPasscode);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        logAudit(db, {
          actor_email: parsed.data.email,
          actor_role: 'anonymous',
          action: 'admin_bootstrap_failed',
          target_type: 'bootstrap',
          result: 'denied',
          details: 'Code d’initialisation administrateur incorrect'
        });
        res.status(403).json({ error: 'Code d’initialisation administrateur incorrect.' });
        return;
      }
    }

    const existingSuper = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number };
    if (existingSuper.cnt > 0) {
      res.status(403).json({ error: 'Un Super Administrateur existe déjà. Connectez-vous avec votre compte.' });
      return;
    }

    const email = parsed.data.email.toLowerCase();
    const existingEmail = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
    if (existingEmail) {
      res.status(409).json({ error: 'Cette adresse e-mail est déjà utilisée par un compte existant.' });
      return;
    }

    const passwordHash = hashPassword(parsed.data.password);
    const created = db.transaction(() => {
      // Double-check inside transaction to avoid race condition
      const checkAgain = db.prepare("SELECT COUNT(*) as cnt FROM users WHERE role = 'super_admin'").get() as { cnt: number };
      if (checkAgain.cnt > 0) {
        return null;
      }
      const insert = db
        .prepare(`
          INSERT INTO users (email, password_hash, full_name, profession, preferred_lang, role, is_active)
          VALUES (?, ?, ?, ?, 'fr', 'super_admin', 1)
        `)
        .run(email, passwordHash, parsed.data.full_name, parsed.data.profession);

      const userId = Number(insert.lastInsertRowid);
      const token = generateSessionToken();
      const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expiresAt);

      const user = db
        .prepare('SELECT id, email, full_name, profession, preferred_lang, role, is_active, created_at FROM users WHERE id = ?')
        .get(userId);
      return { token, user, userId };
    })();

    if (!created) {
      res.status(403).json({ error: 'Un Super Administrateur vient déjà d’être initialisé.' });
      return;
    }

    logAudit(db, {
      actor_user_id: created.userId,
      actor_email: email,
      actor_role: 'super_admin',
      action: 'admin_bootstrap_claim',
      target_type: 'user',
      target_id: created.userId,
      result: 'success',
      details: 'Création initiale du compte Super Administrateur'
    });

    res.status(201).json({ token: created.token, user: created.user });
  });

  // ==========================================
  // ADMIN CONTROL CENTER — DASHBOARD OVERVIEW
  // ==========================================
  const anyAdmin = requireRole(db, 'super_admin', 'data_admin', 'content_admin', 'tech_admin');

  app.get('/api/admin/dashboard', requireAuth, anyAdmin, (_req, res) => {
    const counts = {
      users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
      activeUsers: (db.prepare('SELECT COUNT(*) as c FROM users WHERE is_active = 1').get() as { c: number }).c,
      admins: (db.prepare("SELECT COUNT(*) as c FROM users WHERE role != 'user'").get() as { c: number }).c,
      territories: (db.prepare('SELECT COUNT(*) as c FROM territories').get() as { c: number }).c,
      indicators: (db.prepare('SELECT COUNT(*) as c FROM indicators').get() as { c: number }).c,
      places: (db.prepare('SELECT COUNT(*) as c FROM places').get() as { c: number }).c,
      sources: (db.prepare('SELECT COUNT(*) as c FROM sources').get() as { c: number }).c,
      datasetsPublished: (db.prepare("SELECT COUNT(*) as c FROM datasets WHERE status = 'published'").get() as { c: number }).c,
      datasetsTotal: (db.prepare('SELECT COUNT(*) as c FROM datasets').get() as { c: number }).c,
      activeLayers: (db.prepare('SELECT COUNT(*) as c FROM map_layers WHERE is_active = 1 AND is_visible = 1').get() as { c: number }).c,
      publishedAnnouncements: (db.prepare('SELECT COUNT(*) as c FROM announcements WHERE is_published = 1').get() as { c: number }).c,
      voiceCalls: (db.prepare('SELECT COUNT(*) as c FROM voice_logs').get() as { c: number }).c,
      voiceErrors: (db.prepare('SELECT COUNT(*) as c FROM voice_logs WHERE success = 0').get() as { c: number }).c,
      aiCalls: (db.prepare('SELECT COUNT(*) as c FROM ai_logs').get() as { c: number }).c,
      aiErrors: (db.prepare('SELECT COUNT(*) as c FROM ai_logs WHERE success = 0').get() as { c: number }).c
    };

    const placesByCategory = db
      .prepare('SELECT category, COUNT(*) as count FROM places GROUP BY category ORDER BY count DESC')
      .all() as Array<{ category: string; count: number }>;

    const territoriesByRegion = db
      .prepare("SELECT region_name, COUNT(*) as count, SUM(population_total) as pop FROM territories WHERE type = 'prefecture' GROUP BY region_name ORDER BY pop DESC")
      .all() as Array<{ region_name: string; count: number; pop: number }>;

    const recentAudit = db
      .prepare('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 10')
      .all();

    const voiceSettings = getVoiceSettings(db);
    const aiSettings = getAiSettings(db);
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');

    const alerts: Array<{ severity: 'info' | 'warning'; message: string }> = [];
    if (!geminiConfigured) {
      alerts.push({
        severity: 'warning',
        message: 'GEMINI_API_KEY non configurée côté serveur : l’assistant IA fonctionne en mode repli structuré.'
      });
    }
    if (counts.voiceErrors > 0) {
      alerts.push({
        severity: 'warning',
        message: `${counts.voiceErrors} événement(s) vocal(aux) signalé(s) avec erreur ou incompréhension.`
      });
    }
    if (counts.aiErrors > 0) {
      alerts.push({
        severity: 'warning',
        message: `${counts.aiErrors} appel(s) IA ont retourné une erreur technique.`
      });
    }

    res.json({
      counts,
      services: {
        sqlite: 'operational',
        voiceAssistant: voiceSettings.enabled ? 'enabled' : 'disabled',
        aiAssistant: aiSettings.enabled ? (geminiConfigured ? 'connected' : 'fallback_only') : 'disabled',
        googleMapsConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY)
      },
      alerts,
      placesByCategory,
      territoriesByRegion,
      recentAudit
    });
  });

  // ==========================================
  // DATASETS & IMPORTS (DATA_ADMIN + SUPER_ADMIN)
  // ==========================================
  const dataRole = requireRole(db, 'data_admin');

  app.get('/api/admin/datasets', requireAuth, anyAdmin, (_req, res) => {
    const datasets = db
      .prepare('SELECT id, title, description, format, category, source_name, source_url, reference_year, license, limits, status, validation_report, row_count, current_version, created_at, updated_at, published_at FROM datasets ORDER BY updated_at DESC, id DESC')
      .all();
    res.json({ datasets });
  });

  app.post('/api/admin/sync-portals', requireAuth, dataRole, async (req: AuthenticatedRequest, res) => {
    try {
      const snapshot = await collectOfficialTogoPortals();
      savePortalSnapshotToDisk(snapshot);
      const applied = applyPortalSnapshotToDb(db, snapshot);

      logAudit(db, {
        actor_user_id: req.user!.id,
        actor_email: req.user!.email,
        actor_role: req.user!.role,
        action: 'portal_sync',
        target_type: 'official_portals',
        target_id: 'geodata+opendata',
        result: 'success',
        details: `Lieux: ${applied.placesInserted}, Indicateurs: ${applied.indicatorsUpserted}, Jeux: ${applied.datasetsUpserted}`
      });

      res.json({
        ok: true,
        syncedAt: snapshot.syncedAt,
        portalStats: snapshot.portalStats,
        applied,
        warnings: snapshot.warnings
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de synchronisation avec les portails officiels.';
      logAudit(db, {
        actor_user_id: req.user!.id,
        actor_email: req.user!.email,
        actor_role: req.user!.role,
        action: 'portal_sync',
        target_type: 'official_portals',
        target_id: 'geodata+opendata',
        result: 'error',
        details: msg
      });
      res.status(502).json({ error: msg });
    }
  });

  app.get('/api/admin/datasets/:id', requireAuth, anyAdmin, (req, res) => {
    const ds = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id);
    if (!ds) {
      res.status(404).json({ error: 'Jeu de données introuvable.' });
      return;
    }
    const versions = db
      .prepare('SELECT id, dataset_id, version_number, metadata_json, note, created_at FROM dataset_versions WHERE dataset_id = ? ORDER BY version_number DESC')
      .all(req.params.id);
    res.json({ dataset: ds, versions });
  });

  const datasetCreateSchema = z.object({
    title: z.string().trim().min(2).max(160),
    description: z.string().trim().min(2).max(600),
    format: z.enum(['csv', 'geojson', 'indicator_batch']),
    category: z.string().trim().min(2).max(60),
    source_name: z.string().trim().min(2).max(160),
    source_url: z.string().trim().max(300).refine(isSafeUrl, 'URL source invalide').optional().default(''),
    reference_year: z.string().trim().min(4).max(32),
    license: z.string().trim().min(2).max(80).optional().default('Open Data'),
    limits: z.string().trim().max(600).optional().default(''),
    raw_payload: z.string().min(2).max(2_000_000)
  });

  app.post('/api/admin/datasets', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    const parsed = datasetCreateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données du jeu de données invalides.', details: parsed.error.flatten() });
      return;
    }

    const validation = validateDatasetPayload(parsed.data.format, parsed.data.raw_payload);
    const initialStatus = validation.valid ? 'validated' : 'draft';

    const insert = db.prepare(`
      INSERT INTO datasets (title, description, format, category, source_name, source_url, reference_year, license, limits, status, validation_report, row_count, raw_payload, current_version, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    `).run(
      stripUnsafeHtml(parsed.data.title),
      stripUnsafeHtml(parsed.data.description),
      parsed.data.format,
      stripUnsafeHtml(parsed.data.category),
      stripUnsafeHtml(parsed.data.source_name),
      parsed.data.source_url,
      stripUnsafeHtml(parsed.data.reference_year),
      stripUnsafeHtml(parsed.data.license),
      stripUnsafeHtml(parsed.data.limits),
      initialStatus,
      JSON.stringify(validation),
      validation.rowCount,
      parsed.data.raw_payload,
      req.user!.id
    );

    const datasetId = Number(insert.lastInsertRowid);
    db.prepare(`
      INSERT INTO dataset_versions (dataset_id, version_number, raw_payload, metadata_json, created_by, note)
      VALUES (?, 1, ?, ?, ?, 'Import initial')
    `).run(
      datasetId,
      parsed.data.raw_payload,
      JSON.stringify({
        title: parsed.data.title,
        source_name: parsed.data.source_name,
        reference_year: parsed.data.reference_year,
        license: parsed.data.license
      }),
      req.user!.id
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_create',
      target_type: 'dataset',
      target_id: datasetId,
      result: 'success',
      details: `${parsed.data.title} (${parsed.data.format}, ${validation.rowCount} entrées, valide=${validation.valid})`
    });

    const created = db.prepare('SELECT * FROM datasets WHERE id = ?').get(datasetId);
    res.status(201).json({ dataset: created, validation });
  });

  app.put('/api/admin/datasets/:id', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    const existing = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id) as
      | (Record<string, unknown> & { id: number; format: 'csv' | 'geojson' | 'indicator_batch'; raw_payload: string; current_version: number })
      | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Jeu de données introuvable.' });
      return;
    }

    const updateSchema = datasetCreateSchema.partial();
    const parsed = updateSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres invalides.' });
      return;
    }

    const nextPayload = parsed.data.raw_payload ?? existing.raw_payload;
    const nextFormat = parsed.data.format ?? existing.format;
    const validation = validateDatasetPayload(nextFormat, nextPayload);
    const nextVersion = existing.current_version + 1;

    db.prepare(`
      UPDATE datasets
      SET title = COALESCE(?, title),
          description = COALESCE(?, description),
          format = ?,
          category = COALESCE(?, category),
          source_name = COALESCE(?, source_name),
          source_url = COALESCE(?, source_url),
          reference_year = COALESCE(?, reference_year),
          license = COALESCE(?, license),
          limits = COALESCE(?, limits),
          raw_payload = ?,
          validation_report = ?,
          row_count = ?,
          status = CASE WHEN ? = 1 THEN (CASE WHEN status = 'published' THEN 'published' ELSE 'validated' END) ELSE 'draft' END,
          current_version = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      parsed.data.title ? stripUnsafeHtml(parsed.data.title) : null,
      parsed.data.description ? stripUnsafeHtml(parsed.data.description) : null,
      nextFormat,
      parsed.data.category ? stripUnsafeHtml(parsed.data.category) : null,
      parsed.data.source_name ? stripUnsafeHtml(parsed.data.source_name) : null,
      parsed.data.source_url ?? null,
      parsed.data.reference_year ? stripUnsafeHtml(parsed.data.reference_year) : null,
      parsed.data.license ? stripUnsafeHtml(parsed.data.license) : null,
      parsed.data.limits !== undefined ? stripUnsafeHtml(parsed.data.limits) : null,
      nextPayload,
      JSON.stringify(validation),
      validation.rowCount,
      validation.valid ? 1 : 0,
      nextVersion,
      existing.id
    );

    db.prepare(`
      INSERT INTO dataset_versions (dataset_id, version_number, raw_payload, metadata_json, created_by, note)
      VALUES (?, ?, ?, ?, ?, 'Mise à jour administrateur')
    `).run(
      existing.id,
      nextVersion,
      nextPayload,
      JSON.stringify(parsed.data),
      req.user!.id
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_update',
      target_type: 'dataset',
      target_id: existing.id,
      result: 'success',
      details: `v${nextVersion}, valide=${validation.valid}`
    });

    const updated = db.prepare('SELECT * FROM datasets WHERE id = ?').get(existing.id);
    res.json({ dataset: updated, validation });
  });

  app.post('/api/admin/datasets/:id/validate', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    const ds = db.prepare('SELECT id, format, raw_payload FROM datasets WHERE id = ?').get(req.params.id) as
      | { id: number; format: 'csv' | 'geojson' | 'indicator_batch'; raw_payload: string }
      | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Jeu de données introuvable.' });
      return;
    }
    const validation = validateDatasetPayload(ds.format, ds.raw_payload);
    db.prepare(`
      UPDATE datasets SET validation_report = ?, row_count = ?, status = ?, updated_at = datetime('now') WHERE id = ?
    `).run(JSON.stringify(validation), validation.rowCount, validation.valid ? 'validated' : 'draft', ds.id);

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_validate',
      target_type: 'dataset',
      target_id: ds.id,
      result: validation.valid ? 'success' : 'error',
      details: validation.valid ? 'Validation OK' : validation.errors.join(' | ')
    });

    res.json({ validation });
  });

  app.post('/api/admin/datasets/:id/publish', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    const ds = db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id) as
      | { id: number; title: string; format: 'csv' | 'geojson' | 'indicator_batch'; raw_payload: string }
      | undefined;
    if (!ds) {
      res.status(404).json({ error: 'Jeu de données introuvable.' });
      return;
    }
    const validation = validateDatasetPayload(ds.format, ds.raw_payload);
    if (!validation.valid) {
      res.status(400).json({ error: 'Publication bloquée : le jeu de données contient des erreurs de validation.', validation });
      return;
    }
    db.prepare(`
      UPDATE datasets SET status = 'published', published_at = datetime('now'), updated_at = datetime('now'), validation_report = ? WHERE id = ?
    `).run(JSON.stringify(validation), ds.id);

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_publish',
      target_type: 'dataset',
      target_id: ds.id,
      result: 'success',
      details: ds.title
    });

    res.json({ ok: true, dataset: db.prepare('SELECT * FROM datasets WHERE id = ?').get(ds.id) });
  });

  app.post('/api/admin/datasets/:id/unpublish', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    db.prepare("UPDATE datasets SET status = 'validated', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_unpublish',
      target_type: 'dataset',
      target_id: req.params.id,
      result: 'success'
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/datasets/:id/archive', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    db.prepare("UPDATE datasets SET status = 'archived', updated_at = datetime('now') WHERE id = ?").run(req.params.id);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_archive',
      target_type: 'dataset',
      target_id: req.params.id,
      result: 'success'
    });
    res.json({ ok: true });
  });

  app.post('/api/admin/datasets/:id/restore', requireAuth, dataRole, (req: AuthenticatedRequest, res) => {
    const versionNumber = Number(req.body?.version_number);
    const ver = db
      .prepare('SELECT * FROM dataset_versions WHERE dataset_id = ? AND version_number = ?')
      .get(req.params.id, versionNumber) as { raw_payload: string } | undefined;

    if (!ver) {
      res.status(404).json({ error: 'Version introuvable pour restauration.' });
      return;
    }

    const ds = db.prepare('SELECT format, current_version FROM datasets WHERE id = ?').get(req.params.id) as {
      format: 'csv' | 'geojson' | 'indicator_batch';
      current_version: number;
    };
    const validation = validateDatasetPayload(ds.format, ver.raw_payload);
    const nextVersion = ds.current_version + 1;

    db.prepare(`
      UPDATE datasets SET raw_payload = ?, validation_report = ?, row_count = ?, status = ?, current_version = ?, updated_at = datetime('now') WHERE id = ?
    `).run(ver.raw_payload, JSON.stringify(validation), validation.rowCount, validation.valid ? 'validated' : 'draft', nextVersion, req.params.id);

    db.prepare(`
      INSERT INTO dataset_versions (dataset_id, version_number, raw_payload, metadata_json, created_by, note)
      VALUES (?, ?, ?, '{}', ?, ?)
    `).run(req.params.id, nextVersion, ver.raw_payload, req.user!.id, `Restauration de la v${versionNumber}`);

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'dataset_restore',
      target_type: 'dataset',
      target_id: req.params.id,
      result: 'success',
      details: `Restauré vers contenu de v${versionNumber} (nouvelle v${nextVersion})`
    });

    res.json({ ok: true, dataset: db.prepare('SELECT * FROM datasets WHERE id = ?').get(req.params.id) });
  });

  // ==========================================
  // MAP LAYERS CRUD (DATA_ADMIN / TECH_ADMIN / SUPER_ADMIN)
  // ==========================================
  const mapLayerRole = requireRole(db, 'data_admin', 'tech_admin');

  app.get('/api/admin/map-layers', requireAuth, anyAdmin, (_req, res) => {
    const layers = db.prepare('SELECT * FROM map_layers ORDER BY display_order ASC, id ASC').all();
    res.json({ layers });
  });

  const layerSchema = z.object({
    id: z.string().trim().min(2).max(60).regex(/^[a-z0-9-_]+$/),
    name: z.string().trim().min(2).max(100),
    description: z.string().trim().min(2).max(300),
    category: z.string().trim().min(2).max(50),
    layer_type: z.enum(['boundary', 'choropleth', 'markers', 'geojson_overlay']),
    color: hexColorSchema,
    symbol: z.string().trim().min(2).max(40).optional().default('layers'),
    is_visible: z.boolean().optional().default(true),
    is_active: z.boolean().optional().default(true),
    display_order: z.number().int().min(1).max(200).optional().default(10),
    source_name: z.string().trim().min(2).max(120),
    geojson_payload: z.string().max(1_000_000).nullable().optional()
  });

  app.post('/api/admin/map-layers', requireAuth, mapLayerRole, (req: AuthenticatedRequest, res) => {
    const parsed = layerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres de couche invalides.', details: parsed.error.flatten() });
      return;
    }

    if (parsed.data.geojson_payload) {
      const check = validateDatasetPayload('geojson', parsed.data.geojson_payload);
      if (!check.valid) {
        res.status(400).json({ error: check.errors.join(' ') });
        return;
      }
    }

    db.prepare(`
      INSERT INTO map_layers (id, name, description, category, layer_type, color, symbol, is_visible, is_active, display_order, source_name, geojson_payload)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsed.data.id,
      stripUnsafeHtml(parsed.data.name),
      stripUnsafeHtml(parsed.data.description),
      stripUnsafeHtml(parsed.data.category),
      parsed.data.layer_type,
      parsed.data.color,
      parsed.data.symbol,
      parsed.data.is_visible ? 1 : 0,
      parsed.data.is_active ? 1 : 0,
      parsed.data.display_order,
      stripUnsafeHtml(parsed.data.source_name),
      parsed.data.geojson_payload ?? null
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'map_layer_create',
      target_type: 'map_layer',
      target_id: parsed.data.id,
      result: 'success'
    });

    res.status(201).json({ layer: db.prepare('SELECT * FROM map_layers WHERE id = ?').get(parsed.data.id) });
  });

  app.put('/api/admin/map-layers/:id', requireAuth, mapLayerRole, (req: AuthenticatedRequest, res) => {
    const existing = db.prepare('SELECT * FROM map_layers WHERE id = ?').get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Couche introuvable.' });
      return;
    }

    const parsed = layerSchema.omit({ id: true }).partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres invalides.' });
      return;
    }

    db.prepare(`
      UPDATE map_layers
      SET name = COALESCE(?, name),
          description = COALESCE(?, description),
          category = COALESCE(?, category),
          layer_type = COALESCE(?, layer_type),
          color = COALESCE(?, color),
          symbol = COALESCE(?, symbol),
          is_visible = COALESCE(?, is_visible),
          is_active = COALESCE(?, is_active),
          display_order = COALESCE(?, display_order),
          source_name = COALESCE(?, source_name),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      parsed.data.name ? stripUnsafeHtml(parsed.data.name) : null,
      parsed.data.description ? stripUnsafeHtml(parsed.data.description) : null,
      parsed.data.category ? stripUnsafeHtml(parsed.data.category) : null,
      parsed.data.layer_type ?? null,
      parsed.data.color ?? null,
      parsed.data.symbol ?? null,
      parsed.data.is_visible !== undefined ? (parsed.data.is_visible ? 1 : 0) : null,
      parsed.data.is_active !== undefined ? (parsed.data.is_active ? 1 : 0) : null,
      parsed.data.display_order ?? null,
      parsed.data.source_name ? stripUnsafeHtml(parsed.data.source_name) : null,
      req.params.id
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'map_layer_update',
      target_type: 'map_layer',
      target_id: req.params.id,
      result: 'success'
    });

    res.json({ layer: db.prepare('SELECT * FROM map_layers WHERE id = ?').get(req.params.id) });
  });

  app.delete('/api/admin/map-layers/:id', requireAuth, mapLayerRole, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM map_layers WHERE id = ?').run(req.params.id);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'map_layer_delete',
      target_type: 'map_layer',
      target_id: req.params.id,
      result: 'success'
    });
    res.json({ ok: true });
  });

  // ==========================================
  // DESIGN EDITOR (CONTENT_ADMIN + SUPER_ADMIN)
  // ==========================================
  const contentRole = requireRole(db, 'content_admin');

  app.get('/api/admin/design', requireAuth, anyAdmin, (_req, res) => {
    const draftRow = db.prepare("SELECT config_json, updated_at FROM design_settings WHERE key = 'draft'").get() as
      | { config_json: string; updated_at: string }
      | undefined;
    const pubRow = db.prepare("SELECT config_json, updated_at FROM design_settings WHERE key = 'published'").get() as
      | { config_json: string; updated_at: string }
      | undefined;
    const versions = db
      .prepare('SELECT id, note, created_at FROM design_versions ORDER BY id DESC LIMIT 15')
      .all();

    res.json({
      draft: draftRow ? JSON.parse(draftRow.config_json) : DEFAULT_DESIGN_CONFIG,
      published: pubRow ? JSON.parse(pubRow.config_json) : DEFAULT_DESIGN_CONFIG,
      draftUpdatedAt: draftRow?.updated_at ?? null,
      publishedUpdatedAt: pubRow?.updated_at ?? null,
      versions
    });
  });

  app.put('/api/admin/design', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const parsed = designConfigSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres de design invalides ou URL bloquée.', details: parsed.error.flatten() });
      return;
    }
    const clean = sanitizeDesignConfig(parsed.data);
    const json = JSON.stringify(clean);

    db.prepare(`
      INSERT OR REPLACE INTO design_settings (key, config_json, updated_by, updated_at)
      VALUES ('draft', ?, ?, datetime('now'))
    `).run(json, req.user!.id);

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'design_save_draft',
      target_type: 'design',
      result: 'success'
    });

    res.json({ draft: clean });
  });

  app.post('/api/admin/design/publish', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const draftRow = db.prepare("SELECT config_json FROM design_settings WHERE key = 'draft'").get() as
      | { config_json: string }
      | undefined;
    const json = draftRow?.config_json ?? JSON.stringify(DEFAULT_DESIGN_CONFIG);
    const note = typeof req.body?.note === 'string' ? stripUnsafeHtml(req.body.note).slice(0, 120) : 'Publication design';

    db.transaction(() => {
      db.prepare(`
        INSERT OR REPLACE INTO design_settings (key, config_json, updated_by, updated_at)
        VALUES ('published', ?, ?, datetime('now'))
      `).run(json, req.user!.id);
      db.prepare('INSERT INTO design_versions (config_json, note, created_by) VALUES (?, ?, ?)').run(
        json,
        note,
        req.user!.id
      );
    })();

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'design_publish',
      target_type: 'design',
      result: 'success',
      details: note
    });

    res.json({ published: JSON.parse(json) });
  });

  app.post('/api/admin/design/discard', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const pubRow = db.prepare("SELECT config_json FROM design_settings WHERE key = 'published'").get() as
      | { config_json: string }
      | undefined;
    const json = pubRow?.config_json ?? JSON.stringify(DEFAULT_DESIGN_CONFIG);
    db.prepare("UPDATE design_settings SET config_json = ?, updated_by = ?, updated_at = datetime('now') WHERE key = 'draft'").run(
      json,
      req.user!.id
    );
    res.json({ draft: JSON.parse(json) });
  });

  app.post('/api/admin/design/rollback', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const versionId = Number(req.body?.version_id);
    const ver = db.prepare('SELECT config_json, note FROM design_versions WHERE id = ?').get(versionId) as
      | { config_json: string; note: string }
      | undefined;
    if (!ver) {
      res.status(404).json({ error: 'Version de design introuvable.' });
      return;
    }

    db.transaction(() => {
      db.prepare("INSERT OR REPLACE INTO design_settings (key, config_json, updated_by, updated_at) VALUES ('draft', ?, ?, datetime('now'))").run(
        ver.config_json,
        req.user!.id
      );
      db.prepare("INSERT OR REPLACE INTO design_settings (key, config_json, updated_by, updated_at) VALUES ('published', ?, ?, datetime('now'))").run(
        ver.config_json,
        req.user!.id
      );
    })();

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'design_rollback',
      target_type: 'design',
      target_id: versionId,
      result: 'success',
      details: `Restauration : ${ver.note}`
    });

    res.json({ published: JSON.parse(ver.config_json) });
  });

  // ==========================================
  // VERSIONS & ANNOUNCEMENTS (CONTENT_ADMIN + SUPER_ADMIN)
  // ==========================================
  app.get('/api/admin/versions', requireAuth, anyAdmin, (_req, res) => {
    res.json({ versions: db.prepare('SELECT * FROM app_versions ORDER BY id DESC').all() });
  });

  app.post('/api/admin/versions', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      version_number: z.string().trim().min(2).max(32),
      title: z.string().trim().min(3).max(160),
      new_features: z.string().trim().min(3).max(2000),
      fixes: z.string().trim().max(2000).optional().default(''),
      status: z.enum(['draft', 'published', 'archived']).optional().default('published'),
      release_date: z.string().trim().max(32).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données de version invalides.' });
      return;
    }

    try {
      const insert = db.prepare(`
        INSERT INTO app_versions (version_number, title, new_features, fixes, status, release_date, created_by)
        VALUES (?, ?, ?, ?, ?, COALESCE(?, date('now')), ?)
      `).run(
        stripUnsafeHtml(parsed.data.version_number),
        stripUnsafeHtml(parsed.data.title),
        stripUnsafeHtml(parsed.data.new_features),
        stripUnsafeHtml(parsed.data.fixes),
        parsed.data.status,
        parsed.data.release_date || null,
        req.user!.id
      );

      logAudit(db, {
        actor_user_id: req.user!.id,
        actor_email: req.user!.email,
        actor_role: req.user!.role,
        action: 'version_create',
        target_type: 'app_version',
        target_id: Number(insert.lastInsertRowid),
        result: 'success',
        details: parsed.data.version_number
      });

      res.status(201).json({ version: db.prepare('SELECT * FROM app_versions WHERE id = ?').get(insert.lastInsertRowid) });
    } catch {
      res.status(409).json({ error: 'Ce numéro de version existe déjà.' });
    }
  });

  app.delete('/api/admin/versions/:id', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM app_versions WHERE id = ?').run(req.params.id);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'version_delete',
      target_type: 'app_version',
      target_id: req.params.id,
      result: 'success'
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/announcements', requireAuth, anyAdmin, (_req, res) => {
    res.json({ announcements: db.prepare('SELECT * FROM announcements ORDER BY id DESC').all() });
  });

  const announcementSchema = z.object({
    title: z.string().trim().min(2).max(160),
    message: z.string().trim().min(4).max(1500),
    category: z.enum(['new_feature', 'major_update', 'maintenance', 'bug_fix', 'new_data_source']),
    is_published: z.boolean().optional().default(true),
    scheduled_at: z.string().trim().max(40).nullable().optional(),
    expires_at: z.string().trim().max(40).nullable().optional()
  });

  app.post('/api/admin/announcements', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const parsed = announcementSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Annonce invalide.' });
      return;
    }

    const insert = db.prepare(`
      INSERT INTO announcements (title, message, category, is_published, scheduled_at, expires_at, created_by)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      stripUnsafeHtml(parsed.data.title),
      stripUnsafeHtml(parsed.data.message),
      parsed.data.category,
      parsed.data.is_published ? 1 : 0,
      parsed.data.scheduled_at ?? null,
      parsed.data.expires_at ?? null,
      req.user!.id
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'announcement_create',
      target_type: 'announcement',
      target_id: Number(insert.lastInsertRowid),
      result: 'success',
      details: parsed.data.title
    });

    res.status(201).json({ announcement: db.prepare('SELECT * FROM announcements WHERE id = ?').get(insert.lastInsertRowid) });
  });

  app.put('/api/admin/announcements/:id', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    const parsed = announcementSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Annonce invalide.' });
      return;
    }
    db.prepare(`
      UPDATE announcements
      SET title = COALESCE(?, title),
          message = COALESCE(?, message),
          category = COALESCE(?, category),
          is_published = COALESCE(?, is_published),
          scheduled_at = COALESCE(?, scheduled_at),
          expires_at = COALESCE(?, expires_at),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      parsed.data.title ? stripUnsafeHtml(parsed.data.title) : null,
      parsed.data.message ? stripUnsafeHtml(parsed.data.message) : null,
      parsed.data.category ?? null,
      parsed.data.is_published !== undefined ? (parsed.data.is_published ? 1 : 0) : null,
      parsed.data.scheduled_at ?? null,
      parsed.data.expires_at ?? null,
      req.params.id
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'announcement_update',
      target_type: 'announcement',
      target_id: req.params.id,
      result: 'success'
    });

    res.json({ announcement: db.prepare('SELECT * FROM announcements WHERE id = ?').get(req.params.id) });
  });

  app.delete('/api/admin/announcements/:id', requireAuth, contentRole, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM announcements WHERE id = ?').run(req.params.id);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'announcement_delete',
      target_type: 'announcement',
      target_id: req.params.id,
      result: 'success'
    });
    res.json({ ok: true });
  });

  // ==========================================
  // USER & ROLE MANAGEMENT (SUPER_ADMIN ONLY FOR MUTATIONS)
  // ==========================================
  const superOnly = requireRole(db, 'super_admin');

  app.get('/api/admin/users', requireAuth, anyAdmin, (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const role = typeof req.query.role === 'string' ? req.query.role.trim() : '';
    const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      conditions.push('(email LIKE ? OR full_name LIKE ? OR profession LIKE ?)');
      const pat = `%${q}%`;
      params.push(pat, pat, pat);
    }
    if (role) {
      conditions.push('role = ?');
      params.push(role);
    }
    if (status === 'active') {
      conditions.push('is_active = 1');
    } else if (status === 'suspended') {
      conditions.push('is_active = 0');
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    // Strictly select safe columns — NEVER password_hash
    const users = db
      .prepare(`
        SELECT id, email, full_name, profession, preferred_lang, role, is_active, last_login_at, created_at, updated_at
        FROM users
        ${where}
        ORDER BY CASE WHEN role = 'super_admin' THEN 0 WHEN role != 'user' THEN 1 ELSE 2 END, created_at DESC
        LIMIT 200
      `)
      .all(...params);

    res.json({ users });
  });

  app.patch('/api/admin/users/:id/role', requireAuth, superOnly, (req: AuthenticatedRequest, res) => {
    const targetId = Number(req.params.id);
    const schema = z.object({ role: z.enum(ALL_USER_ROLES) });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Rôle invalide.' });
      return;
    }

    if (targetId === req.user!.id && parsed.data.role !== 'super_admin') {
      res.status(400).json({ error: 'Vous ne pouvez pas rétrograder votre propre compte Super Administrateur.' });
      return;
    }

    const target = db.prepare('SELECT id, email, role FROM users WHERE id = ?').get(targetId) as
      | { id: number; email: string; role: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'Utilisateur introuvable.' });
      return;
    }

    db.prepare("UPDATE users SET role = ?, updated_at = datetime('now') WHERE id = ?").run(parsed.data.role, targetId);

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'user_role_change',
      target_type: 'user',
      target_id: targetId,
      result: 'success',
      details: `${target.email}: ${target.role} -> ${parsed.data.role}`
    });

    res.json({
      user: db
        .prepare('SELECT id, email, full_name, profession, preferred_lang, role, is_active, created_at FROM users WHERE id = ?')
        .get(targetId)
    });
  });

  app.patch('/api/admin/users/:id/status', requireAuth, superOnly, (req: AuthenticatedRequest, res) => {
    const targetId = Number(req.params.id);
    const schema = z.object({ is_active: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Statut invalide.' });
      return;
    }

    if (targetId === req.user!.id && !parsed.data.is_active) {
      res.status(400).json({ error: 'Vous ne pouvez pas suspendre votre propre compte.' });
      return;
    }

    db.transaction(() => {
      db.prepare("UPDATE users SET is_active = ?, updated_at = datetime('now') WHERE id = ?").run(
        parsed.data.is_active ? 1 : 0,
        targetId
      );
      if (!parsed.data.is_active) {
        db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      }
    })();

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: parsed.data.is_active ? 'user_reactivate' : 'user_suspend',
      target_type: 'user',
      target_id: targetId,
      result: 'success'
    });

    res.json({
      user: db
        .prepare('SELECT id, email, full_name, profession, preferred_lang, role, is_active, created_at FROM users WHERE id = ?')
        .get(targetId)
    });
  });

  // ==========================================
  // VOICE & AI ADMIN CONFIGURATION (TECH_ADMIN + SUPER_ADMIN)
  // ==========================================
  const techRole = requireRole(db, 'tech_admin');

  app.get('/api/admin/voice/settings', requireAuth, anyAdmin, (_req, res) => {
    const settings = getVoiceSettings(db);
    const intents = db.prepare('SELECT * FROM voice_intents ORDER BY id ASC').all();
    const logs = db.prepare('SELECT * FROM voice_logs ORDER BY id DESC LIMIT 40').all();
    res.json({ settings, intents, logs });
  });

  app.put('/api/admin/voice/settings', requireAuth, techRole, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      enabled: z.boolean(),
      wake_phrase: z.string().trim().min(3).max(60),
      greeting_text: z.string().trim().min(5).max(200),
      default_speed: z.number().min(0.6).max(1.6),
      auto_read_replies: z.boolean(),
      default_lang: z.enum(['fr', 'en']),
      privacy_no_audio_storage: z.boolean()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres vocaux invalides.' });
      return;
    }

    db.prepare(`
      UPDATE voice_settings
      SET enabled = ?, wake_phrase = ?, greeting_text = ?, default_speed = ?,
          auto_read_replies = ?, default_lang = ?, privacy_no_audio_storage = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(
      parsed.data.enabled ? 1 : 0,
      stripUnsafeHtml(parsed.data.wake_phrase),
      stripUnsafeHtml(parsed.data.greeting_text),
      parsed.data.default_speed,
      parsed.data.auto_read_replies ? 1 : 0,
      parsed.data.default_lang,
      parsed.data.privacy_no_audio_storage ? 1 : 0
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'voice_settings_update',
      target_type: 'voice_settings',
      result: 'success',
      details: `enabled=${parsed.data.enabled}, wake=${parsed.data.wake_phrase}`
    });

    res.json({ settings: getVoiceSettings(db) });
  });

  app.post('/api/admin/voice/intents', requireAuth, techRole, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      intent_key: z.string().trim().min(2).max(60).regex(/^[a-z0-9_]+$/),
      label: z.string().trim().min(2).max(120),
      keywords_csv: z.string().trim().min(2).max(300),
      action_type: z.enum(['navigate', 'map_control', 'compare', 'help']),
      target_route: z.string().trim().max(120).nullable().optional(),
      target_category: z.string().trim().max(50).nullable().optional(),
      response_template: z.string().trim().min(3).max(300),
      requires_confirmation: z.boolean().optional().default(false),
      enabled: z.boolean().optional().default(true)
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Intention vocale invalide.' });
      return;
    }

    db.prepare(`
      INSERT OR REPLACE INTO voice_intents (intent_key, label, keywords_csv, action_type, target_route, target_category, response_template, requires_confirmation, enabled)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      parsed.data.intent_key,
      stripUnsafeHtml(parsed.data.label),
      stripUnsafeHtml(parsed.data.keywords_csv),
      parsed.data.action_type,
      parsed.data.target_route ?? null,
      parsed.data.target_category ?? null,
      stripUnsafeHtml(parsed.data.response_template),
      parsed.data.requires_confirmation ? 1 : 0,
      parsed.data.enabled ? 1 : 0
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'voice_intent_upsert',
      target_type: 'voice_intent',
      target_id: parsed.data.intent_key,
      result: 'success'
    });

    res.status(201).json({ intents: db.prepare('SELECT * FROM voice_intents ORDER BY id ASC').all() });
  });

  app.delete('/api/admin/voice/intents/:id', requireAuth, techRole, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM voice_intents WHERE id = ?').run(req.params.id);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'voice_intent_delete',
      target_type: 'voice_intent',
      target_id: req.params.id,
      result: 'success'
    });
    res.json({ ok: true });
  });

  app.get('/api/admin/ai/settings', requireAuth, anyAdmin, (_req, res) => {
    const settings = getAiSettings(db);
    const logs = db.prepare('SELECT * FROM ai_logs ORDER BY id DESC LIMIT 40').all();
    const geminiKeyConfigured = Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY');
    res.json({
      settings,
      allowedModels: ALLOWED_GEMINI_MODELS,
      geminiKeyConfigured,
      logs
    });
  });

  app.put('/api/admin/ai/settings', requireAuth, techRole, (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      enabled: z.boolean(),
      model: z.enum(ALLOWED_GEMINI_MODELS),
      max_history_turns: z.number().int().min(2).max(20),
      rate_limit_per_min: z.number().int().min(5).max(120),
      rag_enabled: z.boolean(),
      system_tone: z.string().trim().min(2).max(60),
      custom_notice: z.string().trim().max(300).optional().default('')
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres IA invalides.' });
      return;
    }

    db.prepare(`
      UPDATE ai_settings
      SET enabled = ?, model = ?, max_history_turns = ?, rate_limit_per_min = ?,
          rag_enabled = ?, system_tone = ?, custom_notice = ?, updated_at = datetime('now')
      WHERE id = 1
    `).run(
      parsed.data.enabled ? 1 : 0,
      parsed.data.model,
      parsed.data.max_history_turns,
      parsed.data.rate_limit_per_min,
      parsed.data.rag_enabled ? 1 : 0,
      stripUnsafeHtml(parsed.data.system_tone),
      stripUnsafeHtml(parsed.data.custom_notice),
    );

    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'ai_settings_update',
      target_type: 'ai_settings',
      result: 'success',
      details: `enabled=${parsed.data.enabled}, model=${parsed.data.model}, rag=${parsed.data.rag_enabled}`
    });

    res.json({ settings: getAiSettings(db) });
  });

  app.post('/api/admin/ai/test', requireAuth, techRole, async (req: AuthenticatedRequest, res) => {
    const schema = z.object({
      question: z.string().trim().min(2).max(600),
      territoryCode: z.string().trim().max(32).optional()
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Prompt de test invalide.' });
      return;
    }

    const result = await askTerritorialAssistant(db, parsed.data.question, parsed.data.territoryCode, 'fr', []);
    logAudit(db, {
      actor_user_id: req.user!.id,
      actor_email: req.user!.email,
      actor_role: req.user!.role,
      action: 'ai_test_prompt',
      target_type: 'ai_settings',
      result: 'success',
      details: `mode=${result.mode}`
    });
    res.json(result);
  });

  // ==========================================
  // AUDIT LOGS (ANY ADMIN READ)
  // ==========================================
  app.get('/api/admin/audit-logs', requireAuth, anyAdmin, (req, res) => {
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';
    const result = typeof req.query.result === 'string' ? req.query.result.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (action) {
      conditions.push('action LIKE ?');
      params.push(`%${action}%`);
    }
    if (result) {
      conditions.push('result = ?');
      params.push(result);
    }
    if (q) {
      conditions.push('(actor_email LIKE ? OR target_type LIKE ? OR details LIKE ?)');
      const pat = `%${q}%`;
      params.push(pat, pat, pat);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const logs = db
      .prepare(`SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT 200`)
      .all(...params);
    res.json({ logs, adminRoleCount: isAdminRole('super_admin') ? 4 : 4 });
  });
}
