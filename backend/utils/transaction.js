import crypto from 'node:crypto';
import mongoose from 'mongoose';
import IdempotencyKey from '../models/IdempotencyKey.js';
import { ApiError } from './apiResponse.js';

const IDEMPOTENCY_KEY_REGEX = /^[A-Za-z0-9._:-]{8,128}$/;

function isTransactionUnsupportedError(err) {
  const msg = String(err?.message || '');
  return (
    err?.code === 20 || // IllegalOperation: Transaction numbers are only allowed on a replica set member or mongos
    err?.codeName === 'IllegalOperation' ||
    msg.includes('Transaction numbers are only allowed on a replica set') ||
    msg.includes('Standalone servers do not support')
  );
}

/**
 * Executes multi-document work inside a MongoDB ACID transaction.
 * Never silently downgrades to unsafe sequential writes if transactions are unavailable.
 */
export async function runInTransaction(workFn) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(
      async () => {
        result = await workFn(session);
      },
      {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
      }
    );
    return result;
  } catch (err) {
    if (isTransactionUnsupportedError(err)) {
      throw ApiError.serviceUnavailable(
        'Database transactions require a MongoDB replica set or sharded cluster. Operation aborted to preserve data consistency.',
        'TRANSACTIONS_UNAVAILABLE'
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
}

export function extractIdempotencyKey(req) {
  const raw = req?.headers?.['idempotency-key'];
  if (raw === undefined || raw === null || raw === '') return null;
  const trimmed = String(raw).trim();
  if (!IDEMPOTENCY_KEY_REGEX.test(trimmed)) {
    throw ApiError.badRequest(
      'Invalid Idempotency-Key header. Use 8-128 characters (A-Z, a-z, 0-9, ., _, :, -).',
      [],
      'INVALID_IDEMPOTENCY_KEY'
    );
  }
  return trimmed;
}

export function hashRequestPayload(payload) {
  const stable = JSON.stringify(payload ?? {}, (_key, value) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return value;
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, value[key]]));
  });
  return crypto.createHash('sha256').update(stable).digest('hex');
}

/**
 * Checks if an idempotent request has already succeeded.
 * Returns { replay: true, status, body } on exact replay, or throws 409 on payload mismatch.
 */
export async function checkIdempotency({ key, scope, actor, payload, session = null }) {
  if (!key) return { replay: false, requestHash: null };
  const requestHash = hashRequestPayload(payload);
  const query = IdempotencyKey.findOne({ key, scope, actor });
  if (session) query.session(session);
  const existing = await query;

  if (!existing) return { replay: false, requestHash };

  if (existing.requestHash !== requestHash) {
    throw ApiError.conflict(
      'Idempotency-Key was already used with a different request payload.',
      [],
      'IDEMPOTENCY_KEY_REUSED'
    );
  }

  return {
    replay: true,
    status: existing.responseStatus,
    body: existing.responseBody,
    requestHash,
  };
}

export async function saveIdempotencyResult({
  key,
  scope,
  actor,
  requestHash,
  responseStatus,
  responseBody,
  session = null,
}) {
  if (!key || !requestHash) return null;
  const doc = {
    key,
    scope,
    actor,
    requestHash,
    responseStatus,
    responseBody,
  };
  if (session) {
    const [created] = await IdempotencyKey.create([doc], { session });
    return created;
  }
  return IdempotencyKey.create(doc);
}
