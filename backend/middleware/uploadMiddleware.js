import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import multer from 'multer';
import { getConfig } from '../config/env.js';
import { ApiError } from '../utils/apiResponse.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_ROOT = path.resolve(__dirname, '../uploads');

const ALLOWED_CATEGORIES = Object.freeze({
  quotations: {
    mimeTypes: new Set(['application/pdf']),
    extensions: new Set(['.pdf']),
  },
  invoices: {
    mimeTypes: new Set(['application/pdf']),
    extensions: new Set(['.pdf']),
  },
  products: {
    mimeTypes: new Set(['image/png', 'image/jpeg', 'image/webp']),
    extensions: new Set(['.png', '.jpg', '.jpeg', '.webp']),
  },
  'purchase-orders': {
    mimeTypes: new Set(['application/pdf']),
    extensions: new Set(['.pdf']),
  },
});

function ensureDirectory(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function hasValidMagicBytes(filePath, ext) {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buffer = Buffer.alloc(12);
    const bytesRead = fs.readSync(fd, buffer, 0, 12, 0);
    if (bytesRead < 4) return false;

    if (ext === '.pdf') {
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    }
    if (ext === '.png') {
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47
      );
    }
    if (ext === '.jpg' || ext === '.jpeg') {
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    }
    if (ext === '.webp') {
      return (
        bytesRead >= 12 &&
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    }
    return false;
  } finally {
    fs.closeSync(fd);
  }
}

export function removeUploadedFileSafe(storedRelativePath) {
  if (!storedRelativePath || typeof storedRelativePath !== 'string') return;
  try {
    const resolved = path.resolve(UPLOADS_ROOT, storedRelativePath);
    if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) return;
    if (fs.existsSync(resolved)) {
      fs.unlinkSync(resolved);
    }
  } catch {
    // Best-effort cleanup
  }
}

export function resolvePrivateUploadPath(storedRelativePath) {
  if (!storedRelativePath || typeof storedRelativePath !== 'string') {
    throw ApiError.notFound('Document not found.');
  }
  const normalized = storedRelativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  if (normalized.includes('..')) {
    throw ApiError.badRequest('Invalid document path.');
  }
  const resolved = path.resolve(UPLOADS_ROOT, normalized);
  if (!resolved.startsWith(UPLOADS_ROOT + path.sep)) {
    throw ApiError.forbidden('Access to requested path is forbidden.');
  }
  return resolved;
}

/**
 * Creates a secure Multer single-file upload middleware for a private upload category.
 * NOTE: Uploaded files are NOT exposed via express.static() and MUST be served
 * only through authorized controller endpoints.
 * Production note: integrate external malware/antivirus scanning before serving files to end users.
 */
export function createDocumentUploader(category = 'quotations', fieldName = 'document') {
  const policy = ALLOWED_CATEGORIES[category];
  if (!policy) {
    throw new Error(`Unsupported upload category: ${category}`);
  }

  const destDir = path.join(UPLOADS_ROOT, category);
  ensureDirectory(destDir);

  const storage = multer.diskStorage({
    destination(_req, _file, cb) {
      ensureDirectory(destDir);
      cb(null, destDir);
    },
    filename(_req, file, cb) {
      const ext = path.extname(String(file.originalname || '')).toLowerCase();
      const safeExt = policy.extensions.has(ext) ? ext : '';
      cb(null, `${crypto.randomUUID()}${safeExt}`);
    },
  });

  const maxBytes = getConfig().uploadMaxFileSizeMb * 1024 * 1024;

  const upload = multer({
    storage,
    limits: {
      fileSize: maxBytes,
      files: 1,
      fields: 30,
    },
    fileFilter(_req, file, cb) {
      const ext = path.extname(String(file.originalname || '')).toLowerCase();
      const mime = String(file.mimetype || '').toLowerCase();

      if (!policy.extensions.has(ext) || !policy.mimeTypes.has(mime)) {
        return cb(
          ApiError.badRequest(
            `Unsupported file type. Allowed extensions: ${Array.from(policy.extensions).join(', ')}.`,
            [],
            'UNSUPPORTED_FILE_TYPE'
          )
        );
      }
      return cb(null, true);
    },
  }).single(fieldName);

  return function secureUploadMiddleware(req, res, next) {
    upload(req, res, (err) => {
      if (err) {
        if (err instanceof multer.MulterError) {
          if (err.code === 'LIMIT_FILE_SIZE') {
            return next(
              ApiError.badRequest(
                `Uploaded file exceeds maximum allowed size of ${getConfig().uploadMaxFileSizeMb} MB.`,
                [],
                'FILE_TOO_LARGE'
              )
            );
          }
          return next(ApiError.badRequest(`Upload error: ${err.message}`, [], 'UPLOAD_ERROR'));
        }
        return next(err);
      }

      if (req.file) {
        const ext = path.extname(req.file.filename).toLowerCase();
        if (!hasValidMagicBytes(req.file.path, ext)) {
          try {
            fs.unlinkSync(req.file.path);
          } catch {
            // ignore
          }
          return next(
            ApiError.badRequest(
              'Uploaded file content signature does not match its declared type.',
              [],
              'INVALID_FILE_SIGNATURE'
            )
          );
        }
        res.once('finish', () => {
          if (!req.uploadCommitted) removeUploadedFileSafe(req.uploadedRelativePath);
        });
        req.uploadedRelativePath = `${category}/${req.file.filename}`;
      }

      // Safely parse JSON-encoded structured fields sent via multipart/form-data
      if (req.is('multipart/form-data') && req.body && typeof req.body === 'object') {
        for (const field of ['items', 'address']) {
          if (typeof req.body[field] === 'string') {
            try {
              req.body[field] = JSON.parse(req.body[field]);
            } catch {
              return next(ApiError.badRequest(`Field "${field}" must be valid JSON.`));
            }
          }
        }
        for (const intField of ['shippingChargesPaise', 'estimatedDeliveryDays']) {
          if (typeof req.body[intField] === 'string' && /^\d+$/.test(req.body[intField].trim())) {
            req.body[intField] = Number.parseInt(req.body[intField].trim(), 10);
          }
        }
      }

      return next();
    });
  };
}
