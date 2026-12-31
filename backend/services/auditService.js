import AuditLog from '../models/AuditLog.js';

const SENSITIVE_KEY_PATTERNS = [
  /password/i,
  /passwd/i,
  /secret/i,
  /token/i,
  /authorization/i,
  /cookie/i,
  /jwt/i,
  /apikey/i,
  /api_key/i,
  /credential/i,
  /privatekey/i,
  /private_key/i,
];

function isSensitiveKey(key) {
  return SENSITIVE_KEY_PATTERNS.some((pattern) => pattern.test(String(key)));
}

/**
 * Deeply clones and redacts sensitive fields before writing audit snapshots.
 */
export function sanitizeForAudit(value, depth = 0, seen = new WeakSet()) {
  if (value === null || value === undefined) return value;
  if (depth > 8) return '[TRUNCATED]';

  const type = typeof value;
  if (type === 'string' || type === 'number' || type === 'boolean') return value;
  if (value instanceof Date) return value.toISOString();

  // Mongoose ObjectId or plain object with toHexString
  if (typeof value === 'object' && typeof value.toHexString === 'function') {
    return value.toString();
  }

  if (type !== 'object') return String(value);

  if (seen.has(value)) return '[CIRCULAR]';
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => sanitizeForAudit(item, depth + 1, seen));
  }

  const plain =
    typeof value.toObject === 'function' ? value.toObject({ virtuals: false }) : value;

  const sanitized = {};
  for (const [key, val] of Object.entries(plain)) {
    if (key === '__v') continue;
    if (isSensitiveKey(key)) {
      sanitized[key] = '[REDACTED]';
    } else {
      sanitized[key] = sanitizeForAudit(val, depth + 1, seen);
    }
  }
  return sanitized;
}

/**
 * Creates an immutable append-only audit log entry.
 * Failures are logged without exposing secrets or crashing an already-committed master data write.
 */
export async function recordAuditEvent({
  req = null,
  actor = null,
  actorRole = null,
  action,
  entityType,
  entityId = null,
  previousState = null,
  updatedState = null,
  metadata = null,
  session = null,
} = {}) {
  try {
    const resolvedActor = actor ?? req?.user?._id ?? null;
    const resolvedRole = actorRole ?? req?.user?.role ?? null;
    const rawIp = req?.ip || req?.socket?.remoteAddress || null;
    const rawUserAgent = req?.headers?.['user-agent'] || null;

    const payload = {
      actor: resolvedActor,
      actorRole: resolvedRole,
      action,
      entityType,
      entityId: entityId ? String(entityId) : null,
      previousState: previousState ? sanitizeForAudit(previousState) : null,
      updatedState: updatedState ? sanitizeForAudit(updatedState) : null,
      requestId: req?.requestId || null,
      ipAddress: rawIp ? String(rawIp).slice(0, 64) : null,
      userAgent: rawUserAgent ? String(rawUserAgent).slice(0, 500) : null,
      metadata: metadata ? sanitizeForAudit(metadata) : null,
      actionAt: new Date(),
    };

    if (session) {
      const [created] = await AuditLog.create([payload], { session });
      return created;
    }

    return await AuditLog.create(payload);
  } catch (err) {
    if (session) throw err;
    if (process.env.NODE_ENV !== 'test') {
      console.error(
        `[audit] Failed to record audit event action=${action} entityType=${entityType}: ${err?.message || 'Unknown error'}`
      );
    }
    return null;
  }
}
