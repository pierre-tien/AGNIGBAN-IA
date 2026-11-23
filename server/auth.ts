import crypto from 'crypto';
import type { Request, Response, NextFunction } from 'express';
import type Database from 'better-sqlite3';

export const ALLOWED_PROFESSIONS = [
  'Citoyen',
  'Élève / Étudiant',
  'Enseignant',
  'Chercheur',
  'Professionnel informatique',
  'ONG / Organisation',
  'Entrepreneur',
  'Collectivité territoriale',
  'Administration publique',
  'Acteur du développement'
] as const;

export const ADMIN_ROLES = ['super_admin', 'data_admin', 'content_admin', 'tech_admin'] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];
export const ALL_USER_ROLES = ['user', ...ADMIN_ROLES] as const;
export type UserRole = (typeof ALL_USER_ROLES)[number];

export function isAdminRole(role: string | undefined | null): role is AdminRole {
  return Boolean(role && (ADMIN_ROLES as readonly string[]).includes(role));
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function generateSessionToken(): string {
  return crypto.randomBytes(32).toString('hex');
}

export interface AuthenticatedUser {
  id: number;
  email: string;
  full_name: string;
  profession: string;
  preferred_lang: string;
  role: string;
  is_active: number;
  created_at: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
  sessionToken?: string;
}

export function isSafeUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function stripUnsafeHtml(raw: string): string {
  return raw.replace(/<[^>]*>/g, '').trim();
}

export function logAudit(
  db: Database.Database,
  entry: {
    actor_user_id?: number | null;
    actor_email?: string;
    actor_role?: string;
    action: string;
    target_type: string;
    target_id?: string | number;
    result: 'success' | 'denied' | 'error';
    details?: string;
  }
): void {
  try {
    db.prepare(`
      INSERT INTO audit_logs (actor_user_id, actor_email, actor_role, action, target_type, target_id, result, details)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      entry.actor_user_id ?? null,
      entry.actor_email ?? 'anonymous',
      entry.actor_role ?? 'anonymous',
      entry.action,
      entry.target_type,
      entry.target_id !== undefined ? String(entry.target_id) : '',
      entry.result,
      (entry.details ?? '').slice(0, 1000)
    );
  } catch {
    // Audit logging must not crash callers if DB is closing in tests
  }
}

export function createAuthMiddleware(db: Database.Database) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      res.status(401).json({ error: 'Jeton de session invalide.' });
      return;
    }

    const row = db
      .prepare(`
        SELECT u.id, u.email, u.full_name, u.profession, u.preferred_lang, u.role, u.is_active, u.created_at, s.expires_at
        FROM sessions s
        JOIN users u ON u.id = s.user_id
        WHERE s.token = ?
      `)
      .get(token) as (AuthenticatedUser & { expires_at: string }) | undefined;

    if (!row) {
      res.status(401).json({ error: 'Session expirée ou introuvable.' });
      return;
    }

    if (new Date(row.expires_at).getTime() < Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      res.status(401).json({ error: 'Session expirée. Veuillez vous reconnecter.' });
      return;
    }

    if (row.is_active === 0) {
      res.status(403).json({ error: 'Compte suspendu. Veuillez contacter un administrateur.' });
      return;
    }

    req.user = {
      id: row.id,
      email: row.email,
      full_name: row.full_name,
      profession: row.profession,
      preferred_lang: row.preferred_lang,
      role: row.role,
      is_active: row.is_active,
      created_at: row.created_at
    };
    req.sessionToken = token;
    next();
  };
}

export function requireRole(db: Database.Database, ...allowedRoles: AdminRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const user = req.user;
    if (!user) {
      res.status(401).json({ error: 'Authentification requise.' });
      return;
    }

    if (user.role === 'super_admin' || (allowedRoles as string[]).includes(user.role)) {
      next();
      return;
    }

    logAudit(db, {
      actor_user_id: user.id,
      actor_email: user.email,
      actor_role: user.role,
      action: 'admin_access_denied',
      target_type: 'route',
      target_id: `${req.method} ${req.path}`,
      result: 'denied',
      details: `Rôles requis : ${allowedRoles.join(', ')}`
    });

    res.status(403).json({
      error: 'Accès refusé : votre rôle ne dispose pas des permissions requises pour cette action.'
    });
  };
}

// In-memory sliding-window rate limiter for sensitive endpoints
const rateBuckets = new Map<string, number[]>();

export function createRateLimiter(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const key = `${req.ip || 'local'}:${req.path}`;
    const now = Date.now();
    const timestamps = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (timestamps.length >= maxRequests) {
      res.status(429).json({
        error: 'Trop de requêtes effectuées. Veuillez patienter quelques instants avant de réessayer.'
      });
      return;
    }
    timestamps.push(now);
    rateBuckets.set(key, timestamps);
    next();
  };
}
