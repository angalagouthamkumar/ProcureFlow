import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { getConfig } from '../config/env.js';

export function generateToken(user, options = {}) {
  const config = getConfig();
  const userId = typeof user === 'string' ? user : user?._id?.toString() || user?.id?.toString();
  if (!userId) {
    throw new Error('Cannot generate token without a valid user identifier.');
  }

  const payload = {
    sub: userId,
    role: typeof user === 'object' ? user.role : undefined,
    tv: typeof user === 'object' && Number.isInteger(user.tokenVersion) ? user.tokenVersion : 0,
    jti: crypto.randomUUID(),
  };

  return jwt.sign(payload, config.jwt.secret, {
    algorithm: config.jwt.algorithm,
    expiresIn: options.expiresIn || config.jwt.expiresIn,
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
  });
}

export function verifyToken(token) {
  const config = getConfig();
  return jwt.verify(token, config.jwt.secret, {
    algorithms: [config.jwt.algorithm],
    issuer: config.jwt.issuer,
    audience: config.jwt.audience,
  });
}
