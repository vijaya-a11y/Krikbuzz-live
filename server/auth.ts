import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type { AuthUser, UserRole } from '../src/types/match';
import { getDb } from './db';

const JWT_SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const TOKEN_TTL = '7d';

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
}

interface UserRow {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  role: UserRole;
  created_at: string;
}

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: TOKEN_TTL }
  );
}

export function verifyToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
    if (!payload.sub || !payload.email || !payload.role) {
      return null;
    }
    return {
      id: String(payload.sub),
      email: String(payload.email),
      name: String(payload.name || ''),
      role: payload.role === 'admin' ? 'admin' : 'fan',
    };
  } catch {
    return null;
  }
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return null;
  }
  const token = header.slice('Bearer '.length).trim();
  return token || null;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Provide a Bearer token.' });
    return;
  }
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired authentication token.' });
    return;
  }
  // Confirm user still exists and enforce authoritative server-side role from DB
  const db = getDb();
  const row = db
    .prepare('SELECT id, email, name, role FROM users WHERE id = ?')
    .get(decoded.id) as Pick<UserRow, 'id' | 'email' | 'name' | 'role'> | undefined;
  if (!row) {
    res.status(401).json({ error: 'User account not found.' });
    return;
  }
  req.user = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
  next();
}

export function optionalAuth(req: AuthenticatedRequest, _res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  if (token) {
    const decoded = verifyToken(token);
    if (decoded) {
      const db = getDb();
      const row = db
        .prepare('SELECT id, email, name, role FROM users WHERE id = ?')
        .get(decoded.id) as Pick<UserRow, 'id' | 'email' | 'name' | 'role'> | undefined;
      if (row) {
        req.user = { id: row.id, email: row.email, name: row.name, role: row.role };
      }
    }
  }
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.user.role !== 'admin') {
    res.status(403).json({ error: 'Admin role required for this action.' });
    return;
  }
  next();
}

export function hasAnyAdmin(): boolean {
  const db = getDb();
  const row = db.prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get() as { count: number };
  return row.count > 0;
}

export function isEnvAdminConfigured(): boolean {
  return Boolean(process.env.ADMIN_EMAIL?.trim() && process.env.ADMIN_PASSWORD?.trim());
}

export function bootstrapEnvAdminIfConfigured(): void {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD?.trim();
  if (!email || !password) {
    return;
  }
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: string } | undefined;
  const passwordHash = bcrypt.hashSync(password, 10);
  if (existing) {
    db.prepare("UPDATE users SET password_hash = ?, role = 'admin' WHERE id = ?").run(passwordHash, existing.id);
  } else {
    db.prepare(
      'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(crypto.randomUUID(), email, 'Match Admin', passwordHash, 'admin', new Date().toISOString());
  }
}

export function signupUser(input: {
  email: string;
  password: string;
  name: string;
}): { token: string; user: AuthUser } | { error: string; status: number } {
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  const name = String(input.name || '').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please provide a valid email address.', status: 400 };
  }
  if (password.length < 6) {
    return { error: 'Password must be at least 6 characters long.', status: 400 };
  }
  if (name.length < 2 || name.length > 60) {
    return { error: 'Name must be between 2 and 60 characters.', status: 400 };
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return { error: 'An account with this email already exists.', status: 409 };
  }

  const id = crypto.randomUUID();
  const passwordHash = bcrypt.hashSync(password, 10);
  const role: UserRole = 'fan';
  const createdAt = new Date().toISOString();

  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, email, name, passwordHash, role, createdAt);

  const user: AuthUser = { id, email, name, role };
  return { token: signToken(user), user };
}

export function claimFirstRunAdmin(input: {
  email: string;
  password: string;
  name: string;
}): { token: string; user: AuthUser } | { error: string; status: number } {
  if (isEnvAdminConfigured() || hasAnyAdmin()) {
    return { error: 'An administrator account has already been configured.', status: 403 };
  }

  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');
  const name = String(input.name || 'Match Admin').trim();

  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: 'Please provide a valid admin email address.', status: 400 };
  }
  if (password.length < 8) {
    return { error: 'Admin password must be at least 8 characters long.', status: 400 };
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    return { error: 'An account with this email already exists.', status: 409 };
  }

  const id = crypto.randomUUID();
  const passwordHash = bcrypt.hashSync(password, 10);
  const role: UserRole = 'admin';
  const createdAt = new Date().toISOString();

  db.prepare(
    'INSERT INTO users (id, email, name, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, email, name, passwordHash, role, createdAt);

  const user: AuthUser = { id, email, name, role };
  return { token: signToken(user), user };
}

export function loginUser(input: {
  email: string;
  password: string;
}): { token: string; user: AuthUser } | { error: string; status: number } {
  const email = String(input.email || '').trim().toLowerCase();
  const password = String(input.password || '');

  if (!email || !password) {
    return { error: 'Email and password are required.', status: 400 };
  }

  // Env-configured admin override always wins if configured
  const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const envAdminPassword = process.env.ADMIN_PASSWORD?.trim();
  if (envAdminEmail && envAdminPassword && email === envAdminEmail) {
    const providedBuf = Buffer.from(password);
    const expectedBuf = Buffer.from(envAdminPassword);
    const matches =
      providedBuf.length === expectedBuf.length &&
      crypto.timingSafeEqual(providedBuf, expectedBuf);
    if (!matches) {
      return { error: 'Invalid email or password.', status: 401 };
    }
    bootstrapEnvAdminIfConfigured();
  }

  const db = getDb();
  const row = db
    .prepare('SELECT id, email, name, password_hash, role FROM users WHERE email = ?')
    .get(email) as UserRow | undefined;

  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return { error: 'Invalid email or password.', status: 401 };
  }

  const user: AuthUser = {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
  return { token: signToken(user), user };
}
