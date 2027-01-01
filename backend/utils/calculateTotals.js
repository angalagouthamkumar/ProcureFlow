/**
 * Precision-safe financial calculation utilities using integer minor units (INR paise).
 * All monetary amounts in APIs and database documents are integer minor units:
 * 1.00 INR = 100 paise.
 */

export class MonetaryInputError extends RangeError {}

export function isNonNegativeSafeInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isPositiveSafeInteger(value) {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function assertNonNegativePaise(value, fieldName = 'amount') {
  if (!isNonNegativeSafeInteger(value)) {
    throw new MonetaryInputError(`${fieldName} must be a non-negative safe integer in minor units (paise).`);
  }
  return value;
}

export function assertSafeQuantity(value, fieldName = 'quantity') {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    throw new MonetaryInputError(`${fieldName} must be a non-negative finite number.`);
  }
  return value;
}

/**
 * Converts a decimal currency string/number (e.g. "199.95") into integer paise (19995)
 * without floating-point multiplication errors.
 */
export function rupeesToPaise(input) {
  if (typeof input !== 'string' && typeof input !== 'number') {
    throw new TypeError('Amount must be a string or number.');
  }
  const normalized = String(input).trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new MonetaryInputError('Amount must be a valid decimal with at most 2 decimal places.');
  }
  const isNegative = normalized.startsWith('-');
  const unsigned = isNegative ? normalized.slice(1) : normalized;
  const [whole, frac = ''] = unsigned.split('.');
  const paddedFrac = frac.padEnd(2, '0');
  const result = Number(BigInt(whole) * 100n + BigInt(paddedFrac));
  if (!Number.isSafeInteger(result)) {
    throw new MonetaryInputError('Amount exceeds safe integer range.');
  }
  return isNegative ? -result : result;
}

/**
 * Formats integer paise (19995) to an exact decimal string ("199.95").
 */
export function paiseToRupeesString(paise) {
  if (typeof paise !== 'number' || !Number.isSafeInteger(paise)) {
    throw new TypeError('Paise value must be a safe integer.');
  }
  const isNegative = paise < 0;
  const abs = BigInt(Math.abs(paise));
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${isNegative ? '-' : ''}${whole.toString()}.${frac}`;
}

/**
 * Converts a percentage (0..100, up to 2 decimals) into integer basis points (0..10000).
 */
export function percentToBasisPoints(percent, fieldName = 'rate') {
  if (typeof percent !== 'number' || !Number.isFinite(percent) || percent < 0 || percent > 100) {
    throw new MonetaryInputError(`${fieldName} must be a number between 0 and 100.`);
  }
  const scaled = Math.round(percent * 100);
  if (Math.abs(percent * 100 - scaled) > 1e-6) {
    throw new MonetaryInputError(`${fieldName} supports at most 2 decimal places.`);
  }
  return scaled;
}

/**
 * Computes round-half-up percentage of an integer paise amount using BigInt arithmetic.
 */
export function calculatePercentagePaise(amountPaise, ratePercent) {
  assertNonNegativePaise(amountPaise, 'amountPaise');
  const bps = percentToBasisPoints(ratePercent, 'ratePercent');
  if (amountPaise === 0 || bps === 0) return 0;

  const numerator = BigInt(amountPaise) * BigInt(bps);
  // round half up: (numerator + 5000) / 10000
  const result = (numerator + 5000n) / 10000n;
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new MonetaryInputError('Calculated percentage amount exceeds safe integer range.');
  }
  return Number(result);
}

/**
 * Multiplies a quantity (supports up to 3 decimal places for kg/meter/litre)
 * by an integer unitPricePaise with round-half-up BigInt arithmetic.
 */
export function multiplyQuantityByUnitPricePaise(quantity, unitPricePaise) {
  assertSafeQuantity(quantity, 'quantity');
  assertNonNegativePaise(unitPricePaise, 'unitPricePaise');
  if (quantity === 0 || unitPricePaise === 0) return 0;

  const qtyScaled = Math.round(quantity * 1000);
  if (Math.abs(quantity * 1000 - qtyScaled) > 1e-6) {
    throw new MonetaryInputError('quantity supports at most 3 decimal places.');
  }

  const numerator = BigInt(qtyScaled) * BigInt(unitPricePaise);
  const result = (numerator + 500n) / 1000n;
  if (result > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new MonetaryInputError('Calculated line subtotal exceeds safe integer range.');
  }
  return Number(result);
}

/**
 * Calculates precision-safe line item totals in integer paise.
 */
export function calculateLineItemTotals({
  quantity = 0,
  unitPricePaise = 0,
  discountPaise = 0,
  discountRatePercent = 0,
  gstRatePercent = 0,
} = {}) {
  const grossPaise = multiplyQuantityByUnitPricePaise(quantity, unitPricePaise);

  let computedDiscountPaise = 0;
  assertNonNegativePaise(discountPaise, 'discountPaise');
  if (!Number.isFinite(discountRatePercent) || discountRatePercent < 0 || discountRatePercent > 100) {
    throw new MonetaryInputError('Discount rate must be between 0 and 100.');
  }
  if (discountPaise > 0) {
    computedDiscountPaise = discountPaise;
  } else if (discountRatePercent > 0) {
    computedDiscountPaise = calculatePercentagePaise(grossPaise, discountRatePercent);
  }

  if (computedDiscountPaise > grossPaise) {
    throw new MonetaryInputError('Discount cannot exceed line gross amount.');
  }

  const taxableAmountPaise = grossPaise - computedDiscountPaise;
  const taxAmountPaise = calculatePercentagePaise(taxableAmountPaise, gstRatePercent);
  const lineTotalPaise = taxableAmountPaise + taxAmountPaise;

  if (!Number.isSafeInteger(lineTotalPaise)) {
    throw new MonetaryInputError('Line total exceeds safe integer range.');
  }

  return {
    grossPaise,
    discountPaise: computedDiscountPaise,
    taxableAmountPaise,
    taxAmountPaise,
    lineTotalPaise,
  };
}

/**
 * Calculates document totals from line items and optional shipping charges (all integer paise).
 */
export function calculateDocumentTotals({ items = [], shippingChargesPaise = 0 } = {}) {
  assertNonNegativePaise(shippingChargesPaise, 'shippingChargesPaise');
  if (!Array.isArray(items)) {
    throw new TypeError('items must be an array.');
  }

  let grossTotalPaise = 0;
  let discountTotalPaise = 0;
  let subtotalPaise = 0;
  let taxTotalPaise = 0;

  const calculatedItems = items.map((item) => {
    const totals = calculateLineItemTotals(item);
    grossTotalPaise += totals.grossPaise;
    discountTotalPaise += totals.discountPaise;
    subtotalPaise += totals.taxableAmountPaise;
    taxTotalPaise += totals.taxAmountPaise;
    return totals;
  });

  const grandTotalPaise = subtotalPaise + taxTotalPaise + shippingChargesPaise;

  if (!Number.isSafeInteger(grandTotalPaise)) {
    throw new MonetaryInputError('Document grand total exceeds safe integer range.');
  }

  return {
    items: calculatedItems,
    grossTotalPaise,
    discountTotalPaise,
    subtotalPaise,
    taxTotalPaise,
    shippingChargesPaise,
    grandTotalPaise,
  };
}

/**
 * Splits a GST tax total into CGST/SGST (intra-state) or IGST (inter-state).
 * Uses integer math so cgstPaise + sgstPaise === taxAmountPaise exactly (odd paisa assigned to sgstPaise).
 * NOTE: Configurable rule; verify legal place-of-supply requirements in production.
 */
export function splitGstComponents({ taxAmountPaise = 0, isInterState = false } = {}) {
  assertNonNegativePaise(taxAmountPaise, 'taxAmountPaise');
  if (isInterState) {
    return { cgstPaise: 0, sgstPaise: 0, igstPaise: taxAmountPaise };
  }
  const cgstPaise = Math.floor(taxAmountPaise / 2);
  const sgstPaise = taxAmountPaise - cgstPaise;
  return { cgstPaise, sgstPaise, igstPaise: 0 };
}

/**
 * Calculates remaining invoice balance and validates against overpayment.
 */
export function calculateInvoiceBalance({ grandTotalPaise = 0, amountPaidPaise = 0 } = {}) {
  assertNonNegativePaise(grandTotalPaise, 'grandTotalPaise');
  assertNonNegativePaise(amountPaidPaise, 'amountPaidPaise');
  if (amountPaidPaise > grandTotalPaise) {
    throw new MonetaryInputError('Amount paid cannot exceed invoice grand total.');
  }
  return {
    grandTotalPaise,
    amountPaidPaise,
    outstandingAmountPaise: grandTotalPaise - amountPaidPaise,
    isFullyPaid: amountPaidPaise === grandTotalPaise,
    isPartiallyPaid: amountPaidPaise > 0 && amountPaidPaise < grandTotalPaise,
  };
}

/**
 * Calculates budget utilization and reconciliation metrics in integer paise.
 */
export function calculateBudgetReconciliation({
  allocatedAmountPaise = 0,
  committedAmountPaise = 0,
  spentAmountPaise = 0,
} = {}) {
  assertNonNegativePaise(allocatedAmountPaise, 'allocatedAmountPaise');
  assertNonNegativePaise(committedAmountPaise, 'committedAmountPaise');
  assertNonNegativePaise(spentAmountPaise, 'spentAmountPaise');

  const utilizedAmountPaise = committedAmountPaise + spentAmountPaise;
  const remainingAmountPaise = Math.max(0, allocatedAmountPaise - utilizedAmountPaise);
  const utilizationPercent =
    allocatedAmountPaise === 0
      ? 0
      : Number(((utilizedAmountPaise / allocatedAmountPaise) * 100).toFixed(2));

  return {
    allocatedAmountPaise,
    committedAmountPaise,
    spentAmountPaise,
    utilizedAmountPaise,
    remainingAmountPaise,
    utilizationPercent,
    isOverCommitted: utilizedAmountPaise > allocatedAmountPaise,
  };
}
