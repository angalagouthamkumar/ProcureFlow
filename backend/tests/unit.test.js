import test from 'node:test';
import assert from 'node:assert/strict';
import { validateJwtSecret, validateMongoUri } from '../config/env.js';
import {
  rupeesToPaise,
  paiseToRupeesString,
  calculatePercentagePaise,
  calculateLineItemTotals,
  calculateDocumentTotals,
} from '../utils/calculateTotals.js';
import { generateDocumentNumber } from '../utils/generateOrderNumber.js';
import {
  escapeRegex,
  hasUnsafeMongoKeys,
  parseSort,
  pickAllowedFields,
} from '../utils/queryHelpers.js';
import { sanitizeForAudit } from '../services/auditService.js';

test('env validation rejects insecure secrets and placeholder URIs', () => {
  assert.throws(() => validateJwtSecret('', 'development'), /Missing required/);
  assert.throws(() => validateJwtSecret('your_secure_secret', 'development'), /placeholder/);
  assert.throws(() => validateJwtSecret('short-secret', 'production'), /at least 32/);
  assert.ok(validateJwtSecret('a'.repeat(48), 'production'));

  assert.throws(() => validateMongoUri(''), /Missing required/);
  assert.throws(() => validateMongoUri('http://localhost:27017'), /mongodb:\/\//);
  assert.throws(() => validateMongoUri('mongodb+srv://user:<password>@cluster.mongodb.net/db'), /placeholder/);
  assert.ok(validateMongoUri('mongodb://127.0.0.1:27017/smart_procurement_test'));
});

test('financial calculations use exact integer minor units (paise)', () => {
  assert.equal(rupeesToPaise('19.99'), 1999);
  assert.equal(rupeesToPaise('0.10') + rupeesToPaise('0.20'), 30);
  assert.equal(rupeesToPaise(1250.5), 125050);
  assert.equal(paiseToRupeesString(1999), '19.99');
  assert.equal(paiseToRupeesString(5), '0.05');
  assert.throws(() => rupeesToPaise('10.999'), /at most 2 decimal/);

  // 18% GST on 10000 paise (₹100.00) = 1800 paise (₹18.00)
  assert.equal(calculatePercentagePaise(10000, 18), 1800);
  // Rounding half-up check: 0.25% of 1000 paise = 2.5 -> 3 paise
  assert.equal(calculatePercentagePaise(1000, 0.25), 3);

  assert.throws(() => calculateLineItemTotals({ discountPaise: -1 }), /discountPaise/);
  assert.throws(() => calculateLineItemTotals({ discountRatePercent: -1 }), /Discount rate/);
  assert.equal(calculateLineItemTotals({ quantity: 1, unitPricePaise: 101, discountRatePercent: 50 }).discountPaise, 51);
  const line = calculateLineItemTotals({
    quantity: 3,
    unitPricePaise: 1999,
    discountPaise: 97,
    gstRatePercent: 18,
  });
  assert.equal(line.grossPaise, 5997);
  assert.equal(line.discountPaise, 97);
  assert.equal(line.taxableAmountPaise, 5900);
  assert.equal(line.taxAmountPaise, 1062);
  assert.equal(line.lineTotalPaise, 6962);

  const doc = calculateDocumentTotals({
    items: [
      { quantity: 3, unitPricePaise: 1999, discountPaise: 97, gstRatePercent: 18 },
      { quantity: 2.5, unitPricePaise: 1000, gstRatePercent: 12 },
    ],
    shippingChargesPaise: 500,
  });
  assert.equal(doc.subtotalPaise, 5900 + 2500);
  assert.equal(doc.taxTotalPaise, 1062 + 300);
  assert.equal(doc.grandTotalPaise, 8400 + 1362 + 500);

  assert.throws(
    () => calculateLineItemTotals({ quantity: 1, unitPricePaise: 100, discountPaise: 200 }),
    /cannot exceed/
  );
  assert.throws(
    () => calculateLineItemTotals({ quantity: 1, unitPricePaise: 10.5 }),
    /safe integer/
  );
});

test('document number generator produces collision-resistant identifiers', () => {
  const seen = new Set();
  for (let i = 0; i < 200; i += 1) {
    const id = generateDocumentNumber('PO');
    assert.match(id, /^PO-\d{8}-[A-Z0-9]{6}$/);
    seen.add(id);
  }
  assert.equal(seen.size, 200);
});

test('query helpers sanitize regex, block unsafe keys, and enforce sort whitelists', () => {
  assert.equal(escapeRegex('a+b*(c)?'), 'a\\+b\\*\\(c\\)\\?');
  assert.equal(hasUnsafeMongoKeys({ email: { $ne: null } }), true);
  assert.equal(hasUnsafeMongoKeys({ 'a.b': 1 }), true);
  assert.equal(hasUnsafeMongoKeys({ nested: [{ __proto__: {} }] }), false);
  assert.equal(hasUnsafeMongoKeys({ constructor: 'evil' }), true);
  assert.equal(hasUnsafeMongoKeys({ name: 'Acme', status: 'active' }), false);

  assert.deepEqual(parseSort({ sortBy: 'name', sortOrder: 'desc' }, ['name', 'createdAt']), {
    name: -1,
  });
  assert.throws(() => parseSort({ sortBy: 'passwordHash' }, ['name', 'createdAt']), /Invalid sort field/);

  assert.deepEqual(pickAllowedFields({ name: 'A', role: 'admin', extra: 1 }, ['name']), {
    name: 'A',
  });
});

test('audit sanitizer deeply redacts sensitive fields and handles cycles', () => {
  const obj = {
    email: 'user@example.com',
    passwordHash: '$2a$12$secret',
    nested: {
      jwtToken: 'eyJ.abc.def',
      apiKey: 'sk-1234',
      safe: 'value',
    },
  };
  obj.self = obj;

  const clean = sanitizeForAudit(obj);
  assert.equal(clean.email, 'user@example.com');
  assert.equal(clean.passwordHash, '[REDACTED]');
  assert.equal(clean.nested.jwtToken, '[REDACTED]');
  assert.equal(clean.nested.apiKey, '[REDACTED]');
  assert.equal(clean.nested.safe, 'value');
  assert.equal(clean.self, '[CIRCULAR]');
});
