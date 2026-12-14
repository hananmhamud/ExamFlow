import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const EPHEMERAL_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSigningSecret(): string {
  const envSecret = process.env.SESSION_SECRET?.trim();
  return envSecret && envSecret.length >= 16 ? envSecret : EPHEMERAL_SESSION_SECRET;
}

export interface SessionClaims {
  sub: string;
  role: 'coordinator';
  jti: string;
  iat: number;
  exp: number;
}

export interface SecurityAuditEntry {
  id: string;
  action: string;
  actor: string;
  summary: string;
  timestamp: string;
}

const revokedJtis = new Map<string, number>();
const auditLog: SecurityAuditEntry[] = [];

function pruneExpiredRevokedJtis(now = Date.now()): void {
  for (const [jti, exp] of revokedJtis.entries()) {
    if (exp <= now) {
      revokedJtis.delete(jti);
    }
  }
}

export function recordSecurityEvent(action: string, actor: string, summary: string): void {
  auditLog.unshift({
    id: crypto.randomBytes(6).toString('hex'),
    action,
    actor,
    summary: summary.slice(0, 180),
    timestamp: new Date().toISOString(),
  });
  if (auditLog.length > 30) {
    auditLog.length = 30;
  }
}

export function getSecurityAuditLog(): SecurityAuditEntry[] {
  return [...auditLog];
}

export function hashPasscodeScrypt(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPasscodeScrypt(passcode: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex || !/^[0-9a-f]{32}$/i.test(salt) || !/^[0-9a-f]{128}$/i.test(expectedHex)) {
    return false;
  }
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

export function verifyConstantTimeString(input: string, expected: string): boolean {
  const a = crypto.createHash('sha256').update(input).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

export function getEnvCoordinatorPasscode(): string | null {
  const val = process.env.COORDINATOR_PASSCODE?.trim();
  return val && val.length > 0 ? val : null;
}

export function issueSessionToken(subject = 'coordinator', ttlMs = 8 * 60 * 60 * 1000): {
  token: string;
  expiresAt: string;
} {
  const now = Date.now();
  const claims: SessionClaims = {
    sub: subject,
    role: 'coordinator',
    jti: crypto.randomBytes(12).toString('hex'),
    iat: now,
    exp: now + ttlMs,
  };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  return {
    token: `${payload}.${sig}`,
    expiresAt: new Date(claims.exp).toISOString(),
  };
}

export function verifySessionToken(token: string): SessionClaims | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payload, sig] = parts;
  if (!payload || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSigningSecret())
    .update(payload)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionClaims;
    if (!claims || claims.role !== 'coordinator' || !claims.jti || !claims.exp) {
      return null;
    }
    const now = Date.now();
    if (now > claims.exp || revokedJtis.has(claims.jti)) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}

export function revokeSessionToken(token: string): void {
  const claims = verifySessionToken(token);
  if (claims) {
    pruneExpiredRevokedJtis();
    revokedJtis.set(claims.jti, claims.exp);
  }
}

export function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || typeof authHeader !== 'string') return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function requireCoordinator(req: Request, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const claims = token ? verifySessionToken(token) : null;
  if (!claims) {
    res.status(401).json({
      error: 'Coordinator authentication required. Unlock Coordinator mode to modify the schedule.',
      code: 'COORDINATOR_AUTH_REQUIRED',
    });
    return;
  }
  (req as Request & { coordinator?: SessionClaims }).coordinator = claims;
  next();
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  label: string;
}) {
  const hits = new Map<string, number[]>();

  return (req: Request, res: Response, next: NextFunction): void => {
    // Use Express req.ip (governed by trust proxy) rather than raw X-Forwarded-For to prevent header spoofing
    const ip = req.ip || req.socket.remoteAddress || 'unknown';

    const now = Date.now();
    const windowStart = now - options.windowMs;
    const list = (hits.get(ip) ?? []).filter((ts) => ts > windowStart);
    if (list.length >= options.maxRequests) {
      recordSecurityEvent(
        'RATE_LIMIT',
        'client',
        `Blocked burst on ${options.label} (${list.length} requests in window)`,
      );
      res.status(429).json({
        error: `Too many requests for ${options.label}. Please wait a moment and try again.`,
      });
      return;
    }
    list.push(now);
    hits.set(ip, list);

    // Prevent unbounded map growth
    if (hits.size > 2000) {
      for (const [key, timestamps] of hits.entries()) {
        if (timestamps.every((ts) => ts <= windowStart)) {
          hits.delete(key);
        }
      }
    }

    next();
  };
}
