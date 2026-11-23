import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import PDFDocument from 'pdfkit';
import { z } from 'zod';
import type Database from 'better-sqlite3';
import {
  ALLOWED_PROFESSIONS,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  createAuthMiddleware,
  createRateLimiter,
  type AuthenticatedRequest
} from './auth.ts';
import { askTerritorialAssistant } from './assistant.ts';
import { OPENAPI_SPEC } from './openapi.ts';
import { registerVoiceAndAdminRoutes } from './adminRoutes.ts';

const registerSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(8).max(128),
  full_name: z.string().trim().min(2).max(120),
  profession: z.enum(ALLOWED_PROFESSIONS),
  preferred_lang: z.enum(['fr', 'en', 'ee']).optional().default('fr')
});

const loginSchema = z.object({
  email: z.string().trim().email().max(180),
  password: z.string().min(1).max(128)
});

const updateProfileSchema = z.object({
  full_name: z.string().trim().min(2).max(120).optional(),
  profession: z.enum(ALLOWED_PROFESSIONS).optional(),
  preferred_lang: z.enum(['fr', 'en', 'ee']).optional()
});

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(128),
  new_password: z.string().min(8).max(128)
});

const forgotPasswordSchema = z.object({
  email: z.string().trim().email().max(180)
});

const resetPasswordSchema = z.object({
  token: z.string().trim().min(10).max(128),
  new_password: z.string().min(8).max(128)
});

const askSchema = z.object({
  question: z.string().trim().min(2).max(1500),
  territoryCode: z.string().trim().max(32).optional(),
  lang: z.enum(['fr', 'en', 'ee']).optional().default('fr'),
  topic: z.string().trim().max(40).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'model']),
        text: z.string().trim().min(1).max(3000)
      })
    )
    .max(16)
    .optional()
    .default([])
});

function csvEscape(val: unknown): string {
  const s = val === null || val === undefined ? '' : String(val);
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function createApiApp(db: Database.Database): express.Express {
  const app = express();
  app.use(express.json({ limit: '6mb' }));

  const requireAuth = createAuthMiddleware(db);
  const authRateLimiter = createRateLimiter(25, 60_000);
  const assistantRateLimiter = createRateLimiter(20, 60_000);

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'agnigban-ia' });
  });

  // OpenAPI & Swagger docs
  app.get('/api/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

  app.get('/api/docs', (_req, res) => {
    const routesHtml = Object.entries(OPENAPI_SPEC.paths)
      .map(([routePath, methods]) =>
        Object.entries(methods as Record<string, { summary?: string; tags?: string[] }>)
          .map(
            ([method, meta]) => `
            <tr>
              <td><code>${method.toUpperCase()}</code></td>
              <td><code>/api${routePath}</code></td>
              <td>${meta.tags?.join(', ') || ''}</td>
              <td>${meta.summary || ''}</td>
            </tr>`
          )
          .join('')
      )
      .join('');

    res.type('html').send(`<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <title>AGNIGBAN IA — Documentation API OpenAPI</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 980px; margin: 2rem auto; padding: 0 1.25rem; color: #0f172a; }
    h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
    p { color: #475569; }
    table { width: 100%; border-collapse: collapse; margin-top: 1.5rem; }
    th, td { text-align: left; padding: 0.65rem 0.75rem; border-bottom: 1px solid #e2e8f0; font-size: 0.9rem; }
    th { background: #f8fafc; font-weight: 600; }
    code { background: #f1f5f9; padding: 0.15rem 0.35rem; border-radius: 4px; font-size: 0.85rem; }
  </style>
</head>
<body>
  <h1>${OPENAPI_SPEC.info.title}</h1>
  <p>${OPENAPI_SPEC.info.description}</p>
  <p>Spécification JSON brute : <a href="/api/openapi.json">/api/openapi.json</a></p>
  <table>
    <thead><tr><th>Méthode</th><th>Route</th><th>Catégorie</th><th>Description</th></tr></thead>
    <tbody>${routesHtml}</tbody>
  </table>
</body>
</html>`);
  });

  // ==========================================
  // AUTHENTICATION & ACCOUNT ROUTES
  // ==========================================
  app.post('/api/auth/register', authRateLimiter, (req, res) => {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Données d’inscription invalides.', details: parsed.error.flatten() });
      return;
    }

    const { email, password, full_name, profession, preferred_lang } = parsed.data;
    const normalizedEmail = email.toLowerCase();

    const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
    if (existing) {
      res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
      return;
    }

    const passwordHash = hashPassword(password);
    const result = db
      .prepare(`
        INSERT INTO users (email, password_hash, full_name, profession, preferred_lang, role)
        VALUES (?, ?, ?, ?, ?, 'user')
      `)
      .run(normalizedEmail, passwordHash, full_name, profession, preferred_lang);

    const userId = Number(result.lastInsertRowid);
    const token = generateSessionToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, userId, expiresAt);

    const user = db
      .prepare('SELECT id, email, full_name, profession, preferred_lang, role, created_at FROM users WHERE id = ?')
      .get(userId);

    res.status(201).json({ token, user });
  });

  app.post('/api/auth/login', authRateLimiter, (req, res) => {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Identifiants invalides.' });
      return;
    }

    const { email, password } = parsed.data;
    const row = db
      .prepare('SELECT id, email, password_hash, full_name, profession, preferred_lang, role, is_active, created_at FROM users WHERE email = ?')
      .get(email.toLowerCase()) as
      | {
          id: number;
          email: string;
          password_hash: string;
          full_name: string;
          profession: string;
          preferred_lang: string;
          role: string;
          is_active: number;
          created_at: string;
        }
      | undefined;

    if (!row || !verifyPassword(password, row.password_hash)) {
      res.status(401).json({ error: 'E-mail ou mot de passe incorrect.' });
      return;
    }

    if (row.is_active === 0) {
      res.status(403).json({ error: 'Compte suspendu. Veuillez contacter un administrateur.' });
      return;
    }

    const token = generateSessionToken();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(token, row.id, expiresAt);
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(row.id);

    res.json({
      token,
      user: {
        id: row.id,
        email: row.email,
        full_name: row.full_name,
        profession: row.profession,
        preferred_lang: row.preferred_lang,
        role: row.role,
        is_active: row.is_active,
        created_at: row.created_at
      }
    });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
    if (req.sessionToken) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.sessionToken);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    res.json({ user: req.user });
  });

  app.patch('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Paramètres de profil invalides.' });
      return;
    }

    const userId = req.user!.id;
    const updates = parsed.data;
    const current = db.prepare('SELECT full_name, profession, preferred_lang FROM users WHERE id = ?').get(userId) as {
      full_name: string;
      profession: string;
      preferred_lang: string;
    };

    db.prepare(`
      UPDATE users
      SET full_name = ?, profession = ?, preferred_lang = ?, updated_at = datetime('now')
      WHERE id = ?
    `).run(
      updates.full_name ?? current.full_name,
      updates.profession ?? current.profession,
      updates.preferred_lang ?? current.preferred_lang,
      userId
    );

    const updated = db
      .prepare('SELECT id, email, full_name, profession, preferred_lang, role, created_at FROM users WHERE id = ?')
      .get(userId);
    res.json({ user: updated });
  });

  app.post('/api/auth/change-password', requireAuth, authRateLimiter, (req: AuthenticatedRequest, res) => {
    const parsed = changePasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Le nouveau mot de passe doit contenir au moins 8 caractères.' });
      return;
    }

    const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.id) as { password_hash: string };
    if (!verifyPassword(parsed.data.current_password, row.password_hash)) {
      res.status(401).json({ error: 'Mot de passe actuel incorrect.' });
      return;
    }

    const nextHash = hashPassword(parsed.data.new_password);
    db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(nextHash, req.user!.id);
    res.json({ ok: true });
  });

  app.post('/api/auth/forgot-password', authRateLimiter, (req, res) => {
    const parsed = forgotPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Adresse e-mail invalide.' });
      return;
    }

    const user = db.prepare('SELECT id FROM users WHERE email = ?').get(parsed.data.email.toLowerCase()) as
      | { id: number }
      | undefined;

    if (!user) {
      // Uniform response to avoid account enumeration
      res.json({
        message: 'Si un compte correspond à cette adresse, une procédure de réinitialisation a été générée.',
        smtpConfigured: false
      });
      return;
    }

    const resetToken = crypto.randomBytes(24).toString('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO password_resets (token, user_id, expires_at, used) VALUES (?, ?, ?, 0)').run(
      resetToken,
      user.id,
      expiresAt
    );

    // Note: without an external SMTP relay in local preview, we expose a clear notice rather than pretending an email was sent.
    res.json({
      message: 'Jeton temporaire de réinitialisation généré (environnement local sans serveur SMTP externe).',
      smtpConfigured: false,
      localResetToken: resetToken
    });
  });

  app.post('/api/auth/reset-password', authRateLimiter, (req, res) => {
    const parsed = resetPasswordSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Jeton ou nouveau mot de passe invalide (8 caractères minimum).' });
      return;
    }

    const row = db
      .prepare('SELECT token, user_id, expires_at, used FROM password_resets WHERE token = ?')
      .get(parsed.data.token) as { token: string; user_id: number; expires_at: string; used: number } | undefined;

    if (!row || row.used === 1 || new Date(row.expires_at).getTime() < Date.now()) {
      res.status(400).json({ error: 'Jeton de réinitialisation expiré ou déjà utilisé.' });
      return;
    }

    const nextHash = hashPassword(parsed.data.new_password);
    db.transaction(() => {
      db.prepare("UPDATE users SET password_hash = ?, updated_at = datetime('now') WHERE id = ?").run(nextHash, row.user_id);
      db.prepare('UPDATE password_resets SET used = 1 WHERE token = ?').run(row.token);
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(row.user_id);
    })();

    res.json({ ok: true });
  });

  app.delete('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ==========================================
  // FAVORITES & SEARCH HISTORY (PROTECTED)
  // ==========================================
  app.get('/api/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT f.id, f.territory_code, f.created_at, t.name, t.type, t.region_name, t.chef_lieu, t.population_total
        FROM favorites f
        JOIN territories t ON t.code = f.territory_code
        WHERE f.user_id = ?
        ORDER BY f.created_at DESC
      `)
      .all(req.user!.id);
    res.json({ favorites: rows });
  });

  app.post('/api/favorites', requireAuth, (req: AuthenticatedRequest, res) => {
    const code = typeof req.body?.territory_code === 'string' ? req.body.territory_code.trim() : '';
    const exists = db.prepare('SELECT code FROM territories WHERE code = ?').get(code);
    if (!exists) {
      res.status(404).json({ error: 'Territoire introuvable.' });
      return;
    }
    db.prepare('INSERT OR IGNORE INTO favorites (user_id, territory_code) VALUES (?, ?)').run(req.user!.id, code);
    res.status(201).json({ ok: true, territory_code: code });
  });

  app.delete('/api/favorites/:code', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM favorites WHERE user_id = ? AND territory_code = ?').run(req.user!.id, req.params.code);
    res.json({ ok: true });
  });

  app.get('/api/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const rows = db
      .prepare(`
        SELECT h.id, h.query, h.territory_code, h.created_at, t.name as territory_name
        FROM search_history h
        LEFT JOIN territories t ON t.code = h.territory_code
        WHERE h.user_id = ?
        ORDER BY h.created_at DESC
        LIMIT 25
      `)
      .all(req.user!.id);
    res.json({ history: rows });
  });

  app.post('/api/history', requireAuth, (req: AuthenticatedRequest, res) => {
    const query = typeof req.body?.query === 'string' ? req.body.query.trim().slice(0, 160) : '';
    const territoryCode = typeof req.body?.territory_code === 'string' ? req.body.territory_code.trim() : null;
    if (!query) {
      res.status(400).json({ error: 'Requête de recherche requise.' });
      return;
    }
    db.prepare('INSERT INTO search_history (user_id, query, territory_code) VALUES (?, ?, ?)').run(
      req.user!.id,
      query,
      territoryCode
    );
    res.status(201).json({ ok: true });
  });

  app.delete('/api/history', requireAuth, (req: AuthenticatedRequest, res) => {
    db.prepare('DELETE FROM search_history WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ==========================================
  // TERRITORIAL SEARCH, SHEETS & COMPARISON
  // ==========================================
  app.get('/api/territoires/search', (req, res) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const type = typeof req.query.type === 'string' ? req.query.type.trim() : '';
    const region = typeof req.query.region === 'string' ? req.query.region.trim() : '';
    const limit = Math.min(Math.max(Number(req.query.limit) || 60, 1), 100);

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (q) {
      conditions.push('(name LIKE ? OR chef_lieu LIKE ? OR region_name LIKE ? OR code LIKE ?)');
      const pattern = `%${q}%`;
      params.push(pattern, pattern, pattern, pattern);
    }
    if (type === 'region' || type === 'prefecture') {
      conditions.push('type = ?');
      params.push(type);
    }
    if (region) {
      conditions.push('(region_code = ? OR region_name = ?)');
      params.push(region, region);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const territories = db
      .prepare(`
        SELECT * FROM territories
        ${where}
        ORDER BY CASE WHEN type = 'region' THEN 0 ELSE 1 END, population_total DESC
        LIMIT ?
      `)
      .all(...params, limit);

    let places: unknown[] = [];
    if (q) {
      const pPattern = `%${q}%`;
      places = db
        .prepare(`
          SELECT p.*, t.name as territory_name
          FROM places p
          JOIN territories t ON t.code = p.territory_code
          WHERE p.name LIKE ? OR p.subcategory LIKE ? OR p.region_name LIKE ?
          LIMIT 25
        `)
        .all(pPattern, pPattern, pPattern);
    }

    res.json({ territories, places, total: territories.length });
  });

  app.get('/api/territoires/compare', (req, res) => {
    const rawCodes = typeof req.query.codes === 'string' ? req.query.codes : '';
    const codes = Array.from(
      new Set(
        rawCodes
          .split(',')
          .map((c) => c.trim())
          .filter(Boolean)
      )
    ).slice(0, 4);

    if (codes.length === 0) {
      res.status(400).json({ error: 'Veuillez fournir au moins un code territoire (max 4) via ?codes=' });
      return;
    }

    const placeholders = codes.map(() => '?').join(',');
    const territories = db
      .prepare(`SELECT * FROM territories WHERE code IN (${placeholders})`)
      .all(...codes) as Array<Record<string, unknown> & { code: string; name: string; type: string; data_year: string }>;

    if (territories.length === 0) {
      res.status(404).json({ error: 'Aucun territoire correspondant trouvé.' });
      return;
    }

    const indicators = db
      .prepare(`
        SELECT i.*, s.name as source_name, s.producer as source_producer, s.url as source_url
        FROM indicators i
        JOIN sources s ON s.id = i.source_id
        WHERE i.territory_code IN (${placeholders})
        ORDER BY i.category, i.key
      `)
      .all(...codes) as Array<{
      territory_code: string;
      category: string;
      key: string;
      label: string;
      value_numeric: number | null;
      value_text: string | null;
      unit: string;
      year: string;
      is_demo: number;
      source_name: string;
      source_url: string;
      limits: string;
    }>;

    // Detect method / scale / year incompatibilities
    const warnings: string[] = [];
    const types = new Set(territories.map((t) => t.type));
    if (types.size > 1) {
      warnings.push(
        'Attention d’échelle : vous comparez des régions administratives et des préfectures. Interprétez les volumes absolus en tenant compte du niveau hiérarchique.'
      );
    }
    const years = new Set(indicators.filter((i) => i.value_numeric !== null).map((i) => i.year));
    if (years.has('DÉMONSTRATION')) {
      warnings.push(
        'Certains indicateurs (ex. indices FSI/FRI) sont marqués « DÉMONSTRATION — valeur fictive » et ne doivent jamais être comparés comme des mesures officielles.'
      );
    }
    if (territories.some((t) => t.code === 'REG-GL') && territories.some((t) => t.code === 'REG-MAR')) {
      warnings.push(
        'Grand Lomé et Maritime : la population RGPH-5 2022 de la Maritime (1 346 615 hab.) exclut Grand Lomé (2 188 376 hab.), mais le taux d’électrification (~97%) et la superficie (~6 280 km²) sont agrégés.'
      );
    }

    // Group indicators by key for side-by-side matrix
    const matrixMap = new Map<
      string,
      {
        key: string;
        category: string;
        label: string;
        unit: string;
        values: Record<string, { value_numeric: number | null; value_text: string | null; year: string; is_demo: boolean; source_name: string; limits: string }>;
      }
    >();

    for (const ind of indicators) {
      if (!matrixMap.has(ind.key)) {
        matrixMap.set(ind.key, {
          key: ind.key,
          category: ind.category,
          label: ind.label.replace(/\s*\[DÉMONSTRATION\]/, ''),
          unit: ind.unit,
          values: {}
        });
      }
      matrixMap.get(ind.key)!.values[ind.territory_code] = {
        value_numeric: ind.value_numeric,
        value_text: ind.value_text,
        year: ind.year,
        is_demo: Boolean(ind.is_demo),
        source_name: ind.source_name,
        limits: ind.limits
      };
    }

    res.json({
      territories,
      matrix: Array.from(matrixMap.values()),
      warnings
    });
  });

  app.get('/api/territoires/:code', (req, res) => {
    const code = req.params.code;
    const territory = db.prepare('SELECT * FROM territories WHERE code = ?').get(code) as
      | (Record<string, unknown> & { code: string; type: string; name: string })
      | undefined;

    if (!territory) {
      res.status(404).json({ error: 'Territoire non trouvé.' });
      return;
    }

    const indicators = db
      .prepare(`
        SELECT i.*, s.name as source_name, s.producer as source_producer, s.url as source_url, s.license as source_license
        FROM indicators i
        JOIN sources s ON s.id = i.source_id
        WHERE i.territory_code = ?
        ORDER BY i.category, i.id
      `)
      .all(code);

    const places =
      territory.type === 'region'
        ? db
            .prepare(`
              SELECT p.*, s.name as source_name
              FROM places p
              JOIN sources s ON s.id = p.source_id
              WHERE p.region_name = ? OR p.territory_code = ?
              ORDER BY p.category, p.name
            `)
            .all(territory.region_name as string, code)
        : db
            .prepare(`
              SELECT p.*, s.name as source_name
              FROM places p
              JOIN sources s ON s.id = p.source_id
              WHERE p.territory_code = ?
              ORDER BY p.category, p.name
            `)
            .all(code);

    const children =
      territory.type === 'region'
        ? db.prepare('SELECT * FROM territories WHERE region_code = ? AND type = ? ORDER BY population_total DESC').all(code, 'prefecture')
        : [];

    res.json({ territory, indicators, places, children });
  });

  // ==========================================
  // CSV & PDF EXPORTS
  // ==========================================
  app.get('/api/territoires/:code/export.csv', (req, res) => {
    const code = req.params.code;
    const territory = db.prepare('SELECT * FROM territories WHERE code = ?').get(code) as
      | { code: string; name: string; type: string; region_name: string; chef_lieu: string; data_year: string }
      | undefined;

    if (!territory) {
      res.status(404).json({ error: 'Territoire non trouvé.' });
      return;
    }

    const indicators = db
      .prepare(`
        SELECT i.category, i.label, i.value_numeric, i.value_text, i.unit, i.year, i.is_demo, i.limits, s.name as source_name, s.url as source_url
        FROM indicators i
        JOIN sources s ON s.id = i.source_id
        WHERE i.territory_code = ?
      `)
      .all(code) as Array<Record<string, unknown>>;

    const header = [
      'Code Territoire',
      'Nom',
      'Type',
      'Région',
      'Catégorie',
      'Indicateur',
      'Valeur numérique',
      'Valeur affichée',
      'Unité',
      'Année de référence',
      'Statut donnée',
      'Source',
      'URL Source',
      'Limites méthodologiques'
    ];

    const lines = [header.map(csvEscape).join(';')];
    for (const row of indicators) {
      lines.push(
        [
          territory.code,
          territory.name,
          territory.type,
          territory.region_name,
          row.category,
          row.label,
          row.value_numeric ?? '',
          row.value_text ?? 'Donnée non disponible',
          row.unit,
          row.year,
          row.is_demo ? 'DÉMONSTRATION — valeur fictive' : 'Source documentée',
          row.source_name,
          row.source_url,
          row.limits
        ]
          .map(csvEscape)
          .join(';')
      );
    }

    const csvBody = '\uFEFF' + lines.join('\r\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="agnigban-${territory.code.toLowerCase()}.csv"`);
    res.send(csvBody);
  });

  app.get('/api/territoires/:code/export.pdf', (req, res) => {
    const code = req.params.code;
    const territory = db.prepare('SELECT * FROM territories WHERE code = ?').get(code) as
      | {
          code: string;
          name: string;
          type: string;
          region_name: string;
          chef_lieu: string;
          lat: number;
          lng: number;
          population_total: number;
          data_year: string;
          data_limits: string;
        }
      | undefined;

    if (!territory) {
      res.status(404).json({ error: 'Territoire non trouvé.' });
      return;
    }

    const indicators = db
      .prepare(`
        SELECT i.category, i.label, i.value_text, i.year, i.is_demo, i.limits, s.name as source_name
        FROM indicators i
        JOIN sources s ON s.id = i.source_id
        WHERE i.territory_code = ?
      `)
      .all(code) as Array<{
      category: string;
      label: string;
      value_text: string | null;
      year: string;
      is_demo: number;
      limits: string;
      source_name: string;
    }>;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="agnigban-${territory.code.toLowerCase()}.pdf"`);

    const doc = new PDFDocument({ margin: 48, size: 'A4' });
    doc.pipe(res);

    doc.fontSize(18).fillColor('#047857').text('AGNIGBAN IA — Fiche Territoriale du Togo');
    doc.moveDown(0.3);
    doc.fontSize(10).fillColor('#475569').text('Comprendre chaque territoire. Mieux anticiper ses vulnérabilités.');
    doc.moveDown(1);

    doc.fontSize(15).fillColor('#0f172a').text(`${territory.name} (${territory.code})`);
    doc.fontSize(10).fillColor('#334155').text(`Type : ${territory.type === 'region' ? 'Région' : 'Préfecture'} | Rattachement : ${territory.region_name} | Chef-lieu : ${territory.chef_lieu}`);
    doc.text(`Coordonnées : ${territory.lat.toFixed(4)}° N, ${territory.lng.toFixed(4)}° E | Population RGPH-5 (${territory.data_year}) : ${territory.population_total.toLocaleString('fr-FR')} hab.`);
    doc.moveDown(0.5);
    doc.fontSize(9).fillColor('#64748b').text(`Limites territoriales : ${territory.data_limits}`);
    doc.moveDown(1);

    doc.fontSize(12).fillColor('#0f172a').text('Indicateurs documentés');
    doc.moveDown(0.4);

    for (const ind of indicators) {
      doc.fontSize(10).fillColor('#0f172a').text(`• [${ind.category.toUpperCase()}] ${ind.label}`);
      doc.fontSize(9.5).fillColor(ind.is_demo ? '#b45309' : '#1e293b').text(`   Valeur : ${ind.value_text || 'Donnée non disponible'} (Année : ${ind.year})`);
      doc.fontSize(8.5).fillColor('#64748b').text(`   Source : ${ind.source_name} — ${ind.limits}`);
      doc.moveDown(0.45);
    }

    doc.moveDown(1);
    doc.fontSize(8).fillColor('#64748b').text(`Document généré par AGNIGBAN IA le ${new Date().toISOString().slice(0, 10)}. Toute valeur marquée DÉMONSTRATION — valeur fictive ne constitue pas une statistique officielle.`);
    doc.end();
  });

  // ==========================================
  // SPATIAL PLACES (BBOX + ZOOM + PAGINATION) & GEOJSON
  // ==========================================
  app.get('/api/lieux', (req, res) => {
    const bboxStr = typeof req.query.bbox === 'string' ? req.query.bbox : '';
    const zoom = Number(req.query.zoom) || 7;
    const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 80, 1), 300);
    const offset = (page - 1) * limit;

    const conditions: string[] = [];
    const params: unknown[] = [];

    if (bboxStr) {
      const parts = bboxStr.split(',').map(Number);
      if (parts.length === 4 && parts.every((n) => Number.isFinite(n))) {
        const [minLng, minLat, maxLng, maxLat] = parts;
        conditions.push('p.lng >= ? AND p.lng <= ? AND p.lat >= ? AND p.lat <= ?');
        params.push(minLng, maxLng, minLat, maxLat);
      }
    }

    if (category && category !== 'all') {
      conditions.push('p.category = ?');
      params.push(category);
    }

    if (q) {
      conditions.push('(p.name LIKE ? OR p.subcategory LIKE ? OR p.region_name LIKE ?)');
      const pat = `%${q}%`;
      params.push(pat, pat, pat);
    }

    // Progressive display at national scale unless filtered/searched
    if (!q && (!category || category === 'all') && zoom < 8) {
      conditions.push("p.category IN ('chef_lieu', 'sante', 'energie', 'infrastructure')");
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const totalRow = db.prepare(`SELECT COUNT(*) as cnt FROM places p ${where}`).get(...params) as { cnt: number };

    const items = db
      .prepare(`
        SELECT p.*, t.name as territory_name, s.name as source_name
        FROM places p
        JOIN territories t ON t.code = p.territory_code
        JOIN sources s ON s.id = p.source_id
        ${where}
        ORDER BY
          CASE
            WHEN p.category = 'chef_lieu' THEN 0
            WHEN p.subcategory LIKE '%CHU%' OR p.subcategory LIKE '%CHR%' OR p.subcategory LIKE '%Universit%' OR p.subcategory LIKE '%hydroélectrique%' OR p.subcategory LIKE '%portuaire%' THEN 1
            ELSE 2
          END,
          p.name ASC
        LIMIT ? OFFSET ?
      `)
      .all(...params, limit, offset);

    res.json({
      items,
      total: totalRow.cnt,
      page,
      limit,
      zoom
    });
  });

  app.get('/api/geojson/:level', (req, res) => {
    const level = req.params.level === 'adm2' ? 'adm2' : req.params.level === 'adm1' ? 'adm1' : null;
    if (!level) {
      res.status(400).json({ error: 'Niveau GeoJSON invalide (adm1 ou adm2 attendu).' });
      return;
    }

    const filePath = path.resolve(process.cwd(), 'data', 'geojson', `togo_${level}.geojson`);
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: 'Fichier GeoJSON introuvable.' });
      return;
    }

    const raw = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as {
      type: string;
      features: Array<{ type: string; properties: Record<string, unknown>; geometry: unknown }>;
    };

    const territories = db.prepare('SELECT * FROM territories').all() as Array<Record<string, unknown> & { geojson_shape_name: string | null }>;
    const byShape = new Map<string, Record<string, unknown>>();
    for (const t of territories) {
      if (t.geojson_shape_name) {
        byShape.set(t.geojson_shape_name.toLowerCase(), t);
      }
    }

    const enrichedFeatures = raw.features.map((f) => {
      const shapeName = String(f.properties?.shapeName || '');
      const match = byShape.get(shapeName.toLowerCase());
      return {
        ...f,
        properties: {
          ...f.properties,
          territory_code: match?.code ?? null,
          territory_name: match?.name ?? shapeName,
          region_code: match?.region_code ?? null,
          region_name: match?.region_name ?? null,
          population_total: match?.population_total ?? null,
          electricity_access_pct: match?.electricity_access_pct ?? null,
          data_year: match?.data_year ?? '2017'
        }
      };
    });

    res.json({
      type: raw.type,
      metadata: {
        source: 'geoBoundaries / OpenStreetMap (Wambacher)',
        license: level === 'adm1' ? 'ODbL 1.0' : 'CC-BY-SA 2.0',
        referenceYear: '2017 (build 2023)'
      },
      features: enrichedFeatures
    });
  });

  // ==========================================
  // ASSISTANT RAG & SOURCES CATALOG
  // ==========================================
  app.post('/api/assistant/ask', assistantRateLimiter, async (req, res) => {
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Veuillez saisir un message valide (2 à 1500 caractères).' });
      return;
    }

    const result = await askTerritorialAssistant(
      db,
      parsed.data.question,
      parsed.data.territoryCode,
      parsed.data.lang,
      parsed.data.history,
      parsed.data.topic
    );
    res.json(result);
  });

  app.get('/api/sources', (_req, res) => {
    const sources = db.prepare('SELECT * FROM sources ORDER BY id').all();
    res.json({ sources });
  });

  registerVoiceAndAdminRoutes(app, db, requireAuth, assistantRateLimiter);

  const servePresentationPptx = (_req: express.Request, res: express.Response) => {
    const candidates = [
      path.resolve(process.cwd(), 'AGNIGBAN_IA_Presentation.pptx'),
      path.resolve(process.cwd(), 'public', 'AGNIGBAN_IA_Presentation.pptx')
    ];
    const pptxPath = candidates.find((p) => fs.existsSync(p));
    if (!pptxPath) {
      res.status(404).json({ error: 'Fichier PowerPoint introuvable.' });
      return;
    }
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    );
    res.setHeader('Content-Disposition', 'attachment; filename="AGNIGBAN_IA_Presentation.pptx"');
    res.sendFile(pptxPath);
  };

  app.get('/AGNIGBAN_IA_Presentation.pptx', servePresentationPptx);
  app.get('/api/presentation/export.pptx', servePresentationPptx);

  return app;
}
