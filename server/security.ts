import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface SecurityConfig {
  requirePassword: boolean;
  requirePasscode: boolean;
  startupLock: boolean;
}

export interface AuthStatus {
  configured: boolean;
  mode: 'env' | 'claimed' | 'unclaimed';
  hasRecoveryKey: boolean;
  securityConfig: SecurityConfig;
}

interface StoredAuth {
  passcodeHash: string;
  passcodeSalt: string;
  recoveryHash?: string;
  recoverySalt?: string;
  claimedAt: string;
}

const DATA_DIR = fs.existsSync(path.resolve(process.cwd(), 'jarvis-data'))
  ? path.resolve(process.cwd(), 'jarvis-data')
  : path.resolve(process.cwd(), 'neha-data');
const AUTH_FILE = path.join(DATA_DIR, 'auth.json');
const SECURITY_CONFIG_FILE = path.join(DATA_DIR, 'security_config.json');

const DEFAULT_SECURITY_CONFIG: SecurityConfig = {
  requirePassword: false,
  requirePasscode: false,
  startupLock: false,
};

// Ephemeral fallback signing key when SESSION_SECRET is not provided in environment
const SESSION_SIGNING_KEY = process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16
  ? process.env.SESSION_SECRET
  : crypto.randomBytes(32).toString('hex');

const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const RESET_CODE_TTL_MS = 10 * 60 * 1000;
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

let pendingServerReset: {
  codeHash: string;
  salt: string;
  expiresAt: number;
  lastRequestedAt: number;
} | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function getEnvAccessToken(): string {
  return (process.env.NEHA_ACCESS_TOKEN || process.env.JARVIS_ACCESS_TOKEN || '').trim();
}

function readStoredAuth(): StoredAuth | null {
  try {
    if (!fs.existsSync(AUTH_FILE)) {
      return null;
    }
    const raw = fs.readFileSync(AUTH_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoredAuth>;
    if (typeof parsed.passcodeHash === 'string' && typeof parsed.passcodeSalt === 'string') {
      return {
        passcodeHash: parsed.passcodeHash,
        passcodeSalt: parsed.passcodeSalt,
        recoveryHash: typeof parsed.recoveryHash === 'string' ? parsed.recoveryHash : undefined,
        recoverySalt: typeof parsed.recoverySalt === 'string' ? parsed.recoverySalt : undefined,
        claimedAt: typeof parsed.claimedAt === 'string' ? parsed.claimedAt : new Date().toISOString(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function hashPasscode(passcode: string, saltHex: string): string {
  const derived = crypto.scryptSync(passcode, Buffer.from(saltHex, 'hex'), 64);
  return derived.toString('hex');
}

function normalizeRecoveryInput(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
}

function generateRecoveryKey(): string {
  const bytes = crypto.randomBytes(12);
  let chars = '';
  for (let i = 0; i < 12; i++) {
    chars += RECOVERY_ALPHABET[bytes[i]! % RECOVERY_ALPHABET.length];
  }
  return `NEHA-${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`;
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function signToken(subject: string): string {
  const payload = {
    sub: subject,
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${sig}`;
}

function verifySignedToken(token: string): { valid: boolean; subject?: string } {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false };
  }
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) {
    return { valid: false };
  }
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(encodedPayload)
    .digest('base64url');

  if (!safeEqualStrings(providedSig, expectedSig)) {
    return { valid: false };
  }

  try {
    const decoded = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as {
      sub?: string;
      exp?: number;
    };
    if (typeof decoded.exp !== 'number' || Date.now() > decoded.exp) {
      return { valid: false };
    }
    return { valid: true, subject: typeof decoded.sub === 'string' ? decoded.sub : 'operator' };
  } catch {
    return { valid: false };
  }
}

function writeStoredAuthAtomic(record: StoredAuth): void {
  ensureDataDir();
  const tempFile = `${AUTH_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(record, null, 2), { mode: 0o600 });
  fs.renameSync(tempFile, AUTH_FILE);
}

export function getSecurityConfig(): SecurityConfig {
  try {
    if (!fs.existsSync(SECURITY_CONFIG_FILE)) {
      return { ...DEFAULT_SECURITY_CONFIG };
    }
    const raw = fs.readFileSync(SECURITY_CONFIG_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<SecurityConfig>;
    return {
      requirePassword:
        typeof parsed.requirePassword === 'boolean'
          ? parsed.requirePassword
          : DEFAULT_SECURITY_CONFIG.requirePassword,
      requirePasscode:
        typeof parsed.requirePasscode === 'boolean'
          ? parsed.requirePasscode
          : DEFAULT_SECURITY_CONFIG.requirePasscode,
      startupLock:
        typeof parsed.startupLock === 'boolean'
          ? parsed.startupLock
          : DEFAULT_SECURITY_CONFIG.startupLock,
    };
  } catch {
    return { ...DEFAULT_SECURITY_CONFIG };
  }
}

export function updateSecurityConfig(
  updates: Partial<SecurityConfig>,
): SecurityConfig {
  const current = getSecurityConfig();
  const next: SecurityConfig = {
    requirePassword:
      typeof updates.requirePassword === 'boolean'
        ? updates.requirePassword
        : current.requirePassword,
    requirePasscode:
      typeof updates.requirePasscode === 'boolean'
        ? updates.requirePasscode
        : current.requirePasscode,
    startupLock:
      typeof updates.startupLock === 'boolean'
        ? updates.startupLock
        : current.startupLock,
  };
  ensureDataDir();
  const tempFile = `${SECURITY_CONFIG_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(next, null, 2), { mode: 0o600 });
  fs.renameSync(tempFile, SECURITY_CONFIG_FILE);
  return next;
}

export function isDirectLaunchEnabled(): boolean {
  if (getEnvAccessToken().length > 0) {
    return false;
  }
  const cfg = getSecurityConfig();
  return !cfg.requirePassword && !cfg.requirePasscode && !cfg.startupLock;
}

export function createDirectSession(): { token: string; expiresInSeconds: number } {
  if (!isDirectLaunchEnabled()) {
    throw new Error('LOCK_REQUIRED');
  }
  return {
    token: signToken('operator-direct'),
    expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function getAuthStatus(): AuthStatus {
  const securityConfig = getSecurityConfig();
  if (getEnvAccessToken().length > 0) {
    return {
      configured: true,
      mode: 'env',
      hasRecoveryKey: false,
      securityConfig: {
        requirePassword: true,
        requirePasscode: true,
        startupLock: true,
      },
    };
  }
  const stored = readStoredAuth();
  if (stored) {
    return {
      configured: true,
      mode: 'claimed',
      hasRecoveryKey: Boolean(stored.recoveryHash && stored.recoverySalt),
      securityConfig,
    };
  }
  return {
    configured: false,
    mode: 'unclaimed',
    hasRecoveryKey: false,
    securityConfig,
  };
}

export function claimOperatorPasscode(
  passcode: string,
): { token: string; expiresInSeconds: number; recoveryKey: string } {
  const envToken = getEnvAccessToken();
  if (envToken.length > 0) {
    throw new Error('ALREADY_CONFIGURED');
  }
  if (readStoredAuth()) {
    throw new Error('ALREADY_CLAIMED');
  }
  const trimmed = passcode.trim();
  if (trimmed.length < 6 || trimmed.length > 128) {
    throw new Error('INVALID_PASSCODE_LENGTH');
  }

  ensureDataDir();
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasscode(trimmed, saltHex);
  const recoveryKey = generateRecoveryKey();
  const recoverySalt = crypto.randomBytes(16).toString('hex');
  const recoveryHash = hashPasscode(normalizeRecoveryInput(recoveryKey), recoverySalt);

  const record: StoredAuth = {
    passcodeHash: hashHex,
    passcodeSalt: saltHex,
    recoveryHash,
    recoverySalt,
    claimedAt: new Date().toISOString(),
  };

  // Atomic create with exclusive flag so concurrent bootstrap requests cannot overwrite
  fs.writeFileSync(AUTH_FILE, JSON.stringify(record, null, 2), { flag: 'wx', mode: 0o600 });

  return {
    token: signToken('operator'),
    expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
    recoveryKey,
  };
}

export function loginOperator(passcode: string): { token: string; expiresInSeconds: number } | null {
  const candidate = passcode.trim();
  if (!candidate) {
    return null;
  }

  const envToken = getEnvAccessToken();
  if (envToken.length > 0) {
    if (!safeEqualStrings(candidate, envToken)) {
      return null;
    }
    return {
      token: signToken('operator-env'),
      expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
    };
  }

  const stored = readStoredAuth();
  if (!stored) {
    return null;
  }
  const candidateHash = hashPasscode(candidate, stored.passcodeSalt);
  if (!safeEqualStrings(candidateHash, stored.passcodeHash)) {
    return null;
  }
  return {
    token: signToken('operator'),
    expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
  };
}

export function changeOperatorPasscode(
  currentPasscode: string,
  newPasscode: string,
): { token: string; expiresInSeconds: number; recoveryKey: string } {
  if (getEnvAccessToken().length > 0) {
    throw new Error('ENV_MANAGED');
  }
  const stored = readStoredAuth();
  if (!stored) {
    throw new Error('NOT_CLAIMED');
  }
  const currentTrimmed = currentPasscode.trim();
  const nextTrimmed = newPasscode.trim();
  if (!currentTrimmed) {
    throw new Error('INVALID_CURRENT_PASSCODE');
  }
  const currentHash = hashPasscode(currentTrimmed, stored.passcodeSalt);
  if (!safeEqualStrings(currentHash, stored.passcodeHash)) {
    throw new Error('INVALID_CURRENT_PASSCODE');
  }
  if (nextTrimmed.length < 6 || nextTrimmed.length > 128) {
    throw new Error('INVALID_PASSCODE_LENGTH');
  }

  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasscode(nextTrimmed, saltHex);
  const recoveryKey = generateRecoveryKey();
  const recoverySalt = crypto.randomBytes(16).toString('hex');
  const recoveryHash = hashPasscode(normalizeRecoveryInput(recoveryKey), recoverySalt);

  const updated: StoredAuth = {
    passcodeHash: hashHex,
    passcodeSalt: saltHex,
    recoveryHash,
    recoverySalt,
    claimedAt: new Date().toISOString(),
  };

  writeStoredAuthAtomic(updated);

  return {
    token: signToken('operator'),
    expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
    recoveryKey,
  };
}

export function requestServerResetCode(): { cooldownSeconds?: number } {
  if (getEnvAccessToken().length > 0) {
    throw new Error('ENV_MANAGED');
  }
  const stored = readStoredAuth();
  if (!stored) {
    throw new Error('NOT_CLAIMED');
  }
  const now = Date.now();
  if (pendingServerReset && now - pendingServerReset.lastRequestedAt < 5000) {
    return { cooldownSeconds: 5 };
  }

  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += RECOVERY_ALPHABET[bytes[i]! % RECOVERY_ALPHABET.length];
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const codeHash = hashPasscode(code, salt);
  pendingServerReset = {
    codeHash,
    salt,
    expiresAt: now + RESET_CODE_TTL_MS,
    lastRequestedAt: now,
  };

  console.info(
    `[Neha AI Security] One-time operator passcode reset code (valid 10 min): ${code.slice(0, 4)}-${code.slice(4, 8)}`,
  );
  return {};
}

export function resetOperatorPasscode(params: {
  recoveryKey?: string;
  resetCode?: string;
  newPasscode: string;
}): { token: string; expiresInSeconds: number; recoveryKey: string } {
  if (getEnvAccessToken().length > 0) {
    throw new Error('ENV_MANAGED');
  }
  const stored = readStoredAuth();
  if (!stored) {
    throw new Error('NOT_CLAIMED');
  }

  const nextTrimmed = params.newPasscode.trim();
  if (nextTrimmed.length < 6 || nextTrimmed.length > 128) {
    throw new Error('INVALID_PASSCODE_LENGTH');
  }

  const normalizedRecovery = normalizeRecoveryInput(params.recoveryKey || '');
  const normalizedReset = normalizeRecoveryInput(params.resetCode || '');

  let verified = false;
  if (normalizedRecovery && stored.recoveryHash && stored.recoverySalt) {
    const candidateHash = hashPasscode(normalizedRecovery, stored.recoverySalt);
    verified = safeEqualStrings(candidateHash, stored.recoveryHash);
  } else if (normalizedReset && pendingServerReset) {
    if (Date.now() <= pendingServerReset.expiresAt) {
      const candidateHash = hashPasscode(normalizedReset, pendingServerReset.salt);
      verified = safeEqualStrings(candidateHash, pendingServerReset.codeHash);
      if (verified) {
        pendingServerReset = null;
      }
    }
  }

  if (!verified) {
    throw new Error('INVALID_RECOVERY_CREDENTIAL');
  }

  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = hashPasscode(nextTrimmed, saltHex);
  const recoveryKey = generateRecoveryKey();
  const recoverySalt = crypto.randomBytes(16).toString('hex');
  const recoveryHash = hashPasscode(normalizeRecoveryInput(recoveryKey), recoverySalt);

  const updated: StoredAuth = {
    passcodeHash: hashHex,
    passcodeSalt: saltHex,
    recoveryHash,
    recoverySalt,
    claimedAt: new Date().toISOString(),
  };

  writeStoredAuthAtomic(updated);

  return {
    token: signToken('operator'),
    expiresInSeconds: Math.floor(SESSION_TTL_MS / 1000),
    recoveryKey,
  };
}

export function verifyAccess(authorizationHeader: string | undefined): { authorized: boolean; subject?: string } {
  if (!authorizationHeader) {
    return { authorized: false };
  }
  const match = authorizationHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return { authorized: false };
  }
  const token = match[1].trim();
  if (!token) {
    return { authorized: false };
  }

  // Allow direct static bearer token if NEHA_ACCESS_TOKEN is configured (for headless Android/Windows clients)
  const envToken = getEnvAccessToken();
  if (envToken.length > 0 && safeEqualStrings(token, envToken)) {
    return { authorized: true, subject: 'device-client' };
  }

  const verified = verifySignedToken(token);
  if (verified.valid) {
    return { authorized: true, subject: verified.subject };
  }

  return { authorized: false };
}
