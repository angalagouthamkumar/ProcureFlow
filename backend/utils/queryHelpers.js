import mongoose from 'mongoose';
import { getConfig } from '../config/env.js';
import { ApiError } from './apiResponse.js';

/**
 * Escapes special regex metacharacters to prevent ReDoS and regex injection.
 */
export function escapeRegex(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Parses and bounds pagination query parameters safely.
 */
export function parsePagination(query = {}) {
  const { pagination } = getConfig();
  const rawPage = Number.parseInt(String(query.page ?? '1'), 10);
  const rawLimit = Number.parseInt(String(query.limit ?? pagination.defaultLimit), 10);

  const page = Number.isInteger(rawPage) && rawPage >= 1 ? Math.min(rawPage, 100000) : 1;
  const limit =
    Number.isInteger(rawLimit) && rawLimit >= 1
      ? Math.min(rawLimit, pagination.maxLimit)
      : pagination.defaultLimit;

  return {
    page,
    limit,
    skip: (page - 1) * limit,
  };
}

/**
 * Parses sort parameter strictly against a whitelist of permitted model fields.
 * Supports: ?sortBy=name&sortOrder=asc OR ?sort=-createdAt
 */
export function parseSort(query = {}, allowedFields = [], defaultSort = { createdAt: -1 }) {
  const allowedSet = new Set(allowedFields);

  if (typeof query.sortBy === 'string' && query.sortBy.trim()) {
    const field = query.sortBy.trim();
    if (!allowedSet.has(field)) {
      throw ApiError.badRequest(
        `Invalid sort field "${field}". Allowed fields: ${allowedFields.join(', ')}.`
      );
    }
    const rawOrder = String(query.sortOrder ?? 'asc').trim().toLowerCase();
    const direction = rawOrder === 'desc' || rawOrder === '-1' ? -1 : 1;
    return { [field]: direction };
  }

  if (typeof query.sort === 'string' && query.sort.trim()) {
    const sortObj = {};
    const parts = query.sort.split(',').map((s) => s.trim()).filter(Boolean);
    for (const part of parts) {
      const isDesc = part.startsWith('-');
      const field = isDesc ? part.slice(1) : part;
      if (!allowedSet.has(field)) {
        throw ApiError.badRequest(
          `Invalid sort field "${field}". Allowed fields: ${allowedFields.join(', ')}.`
        );
      }
      sortObj[field] = isDesc ? -1 : 1;
    }
    if (Object.keys(sortObj).length > 0) return sortObj;
  }

  return defaultSort;
}

/**
 * Validates that a string is a valid MongoDB ObjectId.
 */
export function isValidObjectId(id) {
  return typeof id === 'string' && /^[0-9a-fA-F]{24}$/.test(id) && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Picks only explicitly allowed own properties from a source object (mass-assignment defense).
 */
export function pickAllowedFields(source, allowedFields = []) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return {};
  }
  const picked = {};
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(source, field) && source[field] !== undefined) {
      picked[field] = source[field];
    }
  }
  return picked;
}

/**
 * Asserts that no unexpected keys are present on an object (strict payload protection).
 */
export function findUnexpectedFields(source, allowedFields = []) {
  if (!source || typeof source !== 'object' || Array.isArray(source)) {
    return [];
  }
  const allowedSet = new Set(allowedFields);
  return Object.keys(source).filter((key) => !allowedSet.has(key));
}

/**
 * Rejects MongoDB operator keys (starting with "$" or containing ".") recursively.
 */
export function hasUnsafeMongoKeys(value, depth = 0) {
  if (depth > 12 || value === null || typeof value !== 'object') {
    return false;
  }
  if (Array.isArray(value)) {
    return value.some((item) => hasUnsafeMongoKeys(item, depth + 1));
  }
  for (const key of Object.keys(value)) {
    if (key.startsWith('$') || key.includes('.') || key === '__proto__' || key === 'constructor' || key === 'prototype') {
      return true;
    }
    if (hasUnsafeMongoKeys(value[key], depth + 1)) {
      return true;
    }
  }
  return false;
}

/**
 * Builds a clean case-insensitive substring regex filter from sanitized input.
 */
export function buildSafeRegex(search) {
  if (typeof search !== 'string') return null;
  const trimmed = search.trim();
  if (!trimmed) return null;
  return new RegExp(escapeRegex(trimmed.slice(0, 100)), 'i');
}
