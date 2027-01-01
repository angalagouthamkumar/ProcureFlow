import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const envPath = path.resolve(__dirname, '../.env');

// Load backend/.env without overriding already-provided environment variables
dotenv.config({ path: envPath, quiet: true });

const ALLOWED_NODE_ENVS = new Set(['development', 'test', 'production']);

const INSECURE_SECRET_PLACEHOLDERS = new Set([
  'secret',
  'your_secure_secret',
  'your_jwt_secret',
  'changeme',
  'change_me',
  'jwt_secret',
  'development_secret',
  'test_secret',
  'default',
  'password',
  '123456',
]);

function parsePositiveInt(raw, fallback, { min = 1, max = Number.MAX_SAFE_INTEGER } = {}) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const parsed = Number.parseInt(String(raw), 10);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`Invalid integer configuration value: expected between ${min} and ${max}.`);
  }
  return parsed;
}

function parseBoolean(raw, fallback = false) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const normalized = String(raw).trim().toLowerCase();
  if (['true', '1', 'yes'].includes(normalized)) return true;
  if (['false', '0', 'no'].includes(normalized)) return false;
  throw new Error(`Invalid boolean configuration value: "${normalized}".`);
}

function parseOrigins(raw) {
  if (!raw || typeof raw !== 'string') return ['http://localhost:5173'];
  const origins = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return origins.length > 0 ? origins : ['http://localhost:5173'];
}

export function validateJwtSecret(secret, nodeEnv = process.env.NODE_ENV || 'development') {
  if (!secret || typeof secret !== 'string' || secret.trim().length === 0) {
    throw new Error('Missing required environment variable: JWT_SECRET.');
  }

  const trimmed = secret.trim();
  const lowered = trimmed.toLowerCase();

  if (
    INSECURE_SECRET_PLACEHOLDERS.has(lowered) ||
    lowered.startsWith('replace_with') ||
    lowered.startsWith('your_')
  ) {
    throw new Error('JWT_SECRET uses an insecure placeholder value. Provide a strong random secret.');
  }

  const minLength = nodeEnv === 'production' ? 32 : 24;
  if (trimmed.length < minLength) {
    throw new Error(`JWT_SECRET must be at least ${minLength} characters long for ${nodeEnv}.`);
  }

  return trimmed;
}

export function validateMongoUri(uri) {
  if (!uri || typeof uri !== 'string' || uri.trim().length === 0) {
    throw new Error('Missing required environment variable: MONGO_URI.');
  }

  const trimmed = uri.trim();
  if (!trimmed.startsWith('mongodb://') && !trimmed.startsWith('mongodb+srv://')) {
    throw new Error('MONGO_URI must start with "mongodb://" or "mongodb+srv://".');
  }

  if (trimmed.includes('<password>') || trimmed.includes('your_mongodb_connection_string')) {
    throw new Error('MONGO_URI contains a placeholder value.');
  }

  return trimmed;
}

export function loadConfig({ requireDatabase = true } = {}) {
  const nodeEnv = (process.env.NODE_ENV || 'development').trim().toLowerCase();
  if (!ALLOWED_NODE_ENVS.has(nodeEnv)) {
    throw new Error(
      `Invalid NODE_ENV "${nodeEnv}". Allowed values: ${Array.from(ALLOWED_NODE_ENVS).join(', ')}.`
    );
  }

  const port = parsePositiveInt(process.env.PORT, 5001, { min: 1, max: 65535 });
  const mongoUri = requireDatabase
    ? validateMongoUri(process.env.MONGO_URI)
    : process.env.MONGO_URI
      ? validateMongoUri(process.env.MONGO_URI)
      : '';
  const jwtSecret = validateJwtSecret(process.env.JWT_SECRET, nodeEnv);
  const jwtExpiresIn = (process.env.JWT_EXPIRES_IN || '7d').trim();

  const clientOrigins = parseOrigins(process.env.CLIENT_URL);
  const allowPublicRegistration = parseBoolean(process.env.ALLOW_PUBLIC_REGISTRATION, false);
  if (nodeEnv === 'production') {
    if (clientOrigins.some(origin => !URL.canParse(origin) || new URL(origin).protocol !== 'https:' ||
        new URL(origin).origin !== origin || origin.includes('*'))) {
      throw new Error('Production CLIENT_URL requires exact HTTPS origins.');
    }
    if (allowPublicRegistration) throw new Error('Disable public registration in production.');
  }
  const trustProxy = parseBoolean(process.env.TRUST_PROXY, false);

  const requestBodyLimit = (process.env.REQUEST_BODY_LIMIT || '1mb').trim();
  const uploadMaxFileSizeMb = parsePositiveInt(process.env.UPLOAD_MAX_FILE_SIZE_MB, 5, {
    min: 1,
    max: 50,
  });

  const rateLimitWindowMs = parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 15 * 60 * 1000, {
    min: 1000,
    max: 24 * 60 * 60 * 1000,
  });
  const rateLimitMaxRequests = parsePositiveInt(process.env.RATE_LIMIT_MAX_REQUESTS, 300, {
    min: 1,
    max: 100000,
  });
  const authRateLimitWindowMs = parsePositiveInt(
    process.env.AUTH_RATE_LIMIT_WINDOW_MS,
    15 * 60 * 1000,
    { min: 1000, max: 24 * 60 * 60 * 1000 }
  );
  const authRateLimitMaxRequests = parsePositiveInt(
    process.env.AUTH_RATE_LIMIT_MAX_REQUESTS,
    20,
    { min: 1, max: 10000 }
  );

  const bcryptSaltRounds = parsePositiveInt(process.env.BCRYPT_SALT_ROUNDS, 12, {
    min: nodeEnv === 'test' ? 4 : 10,
    max: 15,
  });

  const defaultPageLimit = parsePositiveInt(process.env.DEFAULT_PAGE_LIMIT, 20, {
    min: 1,
    max: 100,
  });
  const maxPageLimit = parsePositiveInt(process.env.MAX_PAGE_LIMIT, 100, {
    min: defaultPageLimit,
    max: 500,
  });

  const logLevel = (process.env.LOG_LEVEL || (nodeEnv === 'production' ? 'info' : 'dev')).trim();

  return Object.freeze({
    nodeEnv,
    isProduction: nodeEnv === 'production',
    isDevelopment: nodeEnv === 'development',
    isTest: nodeEnv === 'test',
    port,
    apiPrefix: '/api/v1',
    mongoUri,
    jwt: Object.freeze({
      secret: jwtSecret,
      expiresIn: jwtExpiresIn,
      issuer: 'smart-procurement-api',
      audience: 'smart-procurement-client',
      algorithm: 'HS256',
    }),
    clientOrigins: Object.freeze(clientOrigins),
    allowPublicRegistration,
    trustProxy,
    requestBodyLimit,
    uploadMaxFileSizeMb,
    rateLimit: Object.freeze({
      windowMs: rateLimitWindowMs,
      maxRequests: rateLimitMaxRequests,
    }),
    authRateLimit: Object.freeze({
      windowMs: authRateLimitWindowMs,
      maxRequests: authRateLimitMaxRequests,
    }),
    bcryptSaltRounds,
    pagination: Object.freeze({
      defaultLimit: defaultPageLimit,
      maxLimit: maxPageLimit,
    }),
    logLevel,
  });
}

let cachedConfig = null;

export function getConfig() {
  if (!cachedConfig) {
    cachedConfig = loadConfig({ requireDatabase: false });
  }
  return cachedConfig;
}

export function resetConfigCache() {
  cachedConfig = null;
}
