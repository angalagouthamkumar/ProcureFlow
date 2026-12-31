import crypto from 'node:crypto';

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // excludes ambiguous 0, O, 1, I

function randomCode(length = 6) {
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += ALPHABET[bytes[i] % ALPHABET.length];
  }
  return out;
}

function formatUtcDatePart(date = new Date()) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  const day = String(date.getUTCDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/**
 * Generates a collision-resistant identifier with prefix, UTC date, and CSPRNG suffix.
 * Example: PO-20261231-K7M4Q9
 */
export function generateDocumentNumber(prefix = 'DOC', { date = new Date(), randomLength = 6 } = {}) {
  const normalizedPrefix = String(prefix).trim().toUpperCase().replace(/[^A-Z0-9]/g, '') || 'DOC';
  const datePart = formatUtcDatePart(date);
  const suffix = randomCode(Math.max(4, Math.min(12, randomLength)));
  return `${normalizedPrefix}-${datePart}-${suffix}`;
}

export const generatePurchaseRequestNumber = (opts) => generateDocumentNumber('PR', opts);
export const generateQuotationNumber = (opts) => generateDocumentNumber('QTN', opts);
export const generateOrderNumber = (opts) => generateDocumentNumber('PO', opts);
export const generateGoodsReceiptNumber = (opts) => generateDocumentNumber('GRN', opts);
export const generateInternalInvoiceNumber = (opts) => generateDocumentNumber('INV', opts);
export const generatePaymentReference = (opts) => generateDocumentNumber('PAY', opts);
export const generateSupplierCode = (opts) => generateDocumentNumber('SUP', { randomLength: 6, ...opts });

/**
 * Generates an identifier guaranteed not to already exist in the given Mongoose collection.
 * Database unique indexes remain the authoritative concurrency guard.
 */
export async function generateUniqueIdentifier({
  prefix = 'DOC',
  Model,
  field = 'code',
  randomLength = 6,
  maxAttempts = 8,
} = {}) {
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const candidate = generateDocumentNumber(prefix, { randomLength });
    if (!Model) return candidate;
    const exists = await Model.exists({ [field]: candidate });
    if (!exists) return candidate;
  }
  throw new Error(`Unable to generate a unique identifier for prefix "${prefix}" after ${maxAttempts} attempts.`);
}
