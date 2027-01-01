import GoodsReceipt from '../models/GoodsReceipt.js';
import Invoice from '../models/Invoice.js';
import {
  INVOICE_STATUS,
  THREE_WAY_MATCH_STATUS,
} from '../utils/constants.js';
import { calculateDocumentTotals } from '../utils/calculateTotals.js';

export function getMatchTolerances() {
  const priceTolerancePaise = Math.max(
    0,
    Number.parseInt(process.env.MATCH_PRICE_TOLERANCE_PAISE || '0', 10) || 0
  );
  const qtyTolerance = Math.max(
    0,
    Number.parseFloat(process.env.MATCH_QTY_TOLERANCE || '0') || 0
  );
  return { priceTolerancePaise, qtyTolerance };
}

function itemKey(item) {
  if (item.product) return `p:${String(item.product)}`;
  return `d:${String(item.nameSnapshot || item.description || '').trim().toLowerCase()}`;
}

/**
 * Automated three-way matching comparing:
 *  1) Purchase Order
 *  2) Cumulative accepted Goods Receipts
 *  3) Supplier Invoice (accounting for all other active invoices against the same PO)
 *
 * Defaults to exact matching (0 paise price tolerance, 0 quantity tolerance).
 * Never silently approves mismatched invoices.
 */
export async function performThreeWayMatch({
  invoice,
  purchaseOrder,
  session = null,
}) {
  const { priceTolerancePaise, qtyTolerance } = getMatchTolerances();
  const discrepancies = [];

  // 1. Identity & currency checks
  if (String(invoice.supplier) !== String(purchaseOrder.supplier)) {
    discrepancies.push({
      field: 'supplier',
      expected: String(purchaseOrder.supplier),
      actual: String(invoice.supplier),
      notes: 'Invoice supplier does not match purchase order supplier.',
    });
  }

  if (String(invoice.currency).toUpperCase() !== String(purchaseOrder.currency).toUpperCase()) {
    discrepancies.push({
      field: 'currency',
      expected: purchaseOrder.currency,
      actual: invoice.currency,
      notes: 'Invoice currency does not match purchase order currency.',
    });
  }

  // 2. Load Goods Receipts for this PO
  const grnQuery = GoodsReceipt.find({ purchaseOrder: purchaseOrder._id });
  if (session) grnQuery.session(session);
  const receipts = await grnQuery;

  const hasAcceptedReceipt = receipts.some((r) =>
    (r.items || []).some((i) => (i.acceptedQuantity || 0) > 0)
  );

  if (receipts.length === 0 || !hasAcceptedReceipt) {
    discrepancies.push({
      field: 'goodsReceipts',
      expected: 'At least one accepted goods receipt',
      actual: receipts.length,
      notes: 'No accepted goods receipt found for this purchase order.',
    });
    return {
      matchStatus: THREE_WAY_MATCH_STATUS.MISSING_RECEIPT,
      discrepancies,
      tolerances: { priceTolerancePaise, qtyTolerance },
      receiptIds: receipts.map((r) => r._id),
    };
  }

  // 3. Build cumulative accepted quantity map from GRNs
  const acceptedQtyMap = new Map();
  for (const grn of receipts) {
    for (const item of grn.items || []) {
      const key = itemKey(item);
      acceptedQtyMap.set(key, (acceptedQtyMap.get(key) || 0) + Number(item.acceptedQuantity || 0));
    }
  }

  // 4. Build previously invoiced quantity map from OTHER active invoices on the same PO
  const otherInvQuery = Invoice.find({
    purchaseOrder: purchaseOrder._id,
    _id: { $ne: invoice._id },
    status: { $in: [INVOICE_STATUS.MATCHED, INVOICE_STATUS.APPROVED, INVOICE_STATUS.PARTIALLY_PAID, INVOICE_STATUS.PAID] },
  });
  if (session) otherInvQuery.session(session);
  const otherInvoices = await otherInvQuery;

  const alreadyInvoicedQtyMap = new Map();
  for (const other of otherInvoices) {
    for (const item of other.items || []) {
      const key = itemKey(item);
      alreadyInvoicedQtyMap.set(key, (alreadyInvoicedQtyMap.get(key) || 0) + Number(item.quantity || 0));
    }
  }

  // 5. Build PO item lookup
  const poItemMap = new Map();
  for (const item of purchaseOrder.items || []) {
    poItemMap.set(itemKey(item), item);
  }

  let hasQtyMismatch = false;
  let hasPriceMismatch = false;

  const billedShipping = otherInvoices.reduce((sum, other) => sum + other.shippingChargesPaise, 0);
  const remainingShipping = Math.max(0, purchaseOrder.shippingChargesPaise - billedShipping);
  if (invoice.shippingChargesPaise > remainingShipping) {
    hasPriceMismatch = true;
    discrepancies.push({
      field: 'shippingChargesPaise',
      expected: remainingShipping,
      actual: invoice.shippingChargesPaise,
      notes: 'Shipping exceeds the remaining approved purchase order charges.',
    });
  }

  // 6. Validate each invoice line item
  for (let i = 0; i < (invoice.items || []).length; i += 1) {
    const invItem = invoice.items[i];
    const key = itemKey(invItem);
    const poItem = poItemMap.get(key);

    if (!poItem) {
      hasQtyMismatch = true;
      discrepancies.push({
        field: `items.${i}.product`,
        expected: 'Item present on purchase order',
        actual: invItem.description,
        notes: `Invoice item "${invItem.description}" is not listed on purchase order ${purchaseOrder.orderNumber}.`,
      });
      continue;
    }

    const totalAccepted = acceptedQtyMap.get(key) || 0;
    const prevInvoiced = alreadyInvoicedQtyMap.get(key) || 0;
    const remainingUninvoiced = Math.max(0, Number((totalAccepted - prevInvoiced).toFixed(3)));

    // Repeated lines share the same accepted quantity and tolerance.
    alreadyInvoicedQtyMap.set(key, prevInvoiced + invItem.quantity);
    if (prevInvoiced + invItem.quantity > totalAccepted + qtyTolerance + 1e-9) {
      hasQtyMismatch = true;
      discrepancies.push({
        field: `items.${i}.quantity`,
        expected: remainingUninvoiced,
        actual: invItem.quantity,
        notes: `Invoiced quantity (${invItem.quantity}) exceeds accepted uninvoiced quantity (${remainingUninvoiced}) for "${invItem.description}".`,
      });
    }

    if (invItem.gstRate > poItem.gstRate) {
      hasPriceMismatch = true;
      discrepancies.push({
        field: `items.${i}.gstRate`,
        expected: poItem.gstRate,
        actual: invItem.gstRate,
        notes: 'GST rate exceeds the approved purchase order rate.',
      });
    }

    if (invItem.unitPricePaise > poItem.unitPricePaise + priceTolerancePaise) {
      hasPriceMismatch = true;
      discrepancies.push({
        field: `items.${i}.unitPricePaise`,
        expected: poItem.unitPricePaise,
        actual: invItem.unitPricePaise,
        notes: `Invoice unit price (${invItem.unitPricePaise} paise) exceeds approved PO unit price (${poItem.unitPricePaise} paise) for "${invItem.description}".`,
      });
    }
  }

  const billed = otherInvoices.reduce((sum, other) => sum + other.grandTotalPaise, 0);
  if (invoice.grandTotalPaise > purchaseOrder.grandTotalPaise - billed) {
    hasPriceMismatch = true;
    discrepancies.push({
      field: 'grandTotalPaise',
      expected: Math.max(0, purchaseOrder.grandTotalPaise - billed),
      actual: invoice.grandTotalPaise,
      notes: 'Total exceeds remaining order value after discounts and prior invoices.',
    });
  }

  // 7. Recompute totals server-side to detect tax/total tampering
  const recomputed = calculateDocumentTotals({
    items: (invoice.items || []).map((item) => ({
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      discountPaise: item.discountPaise || 0,
      gstRatePercent: item.gstRate || 0,
    })),
    shippingChargesPaise: invoice.shippingChargesPaise || 0,
  });

  if (recomputed.taxTotalPaise !== invoice.taxTotalPaise) {
    hasPriceMismatch = true;
    discrepancies.push({
      field: 'taxTotalPaise',
      expected: recomputed.taxTotalPaise,
      actual: invoice.taxTotalPaise,
      notes: 'Invoice tax total does not match server-calculated GST amount.',
    });
  }

  if (recomputed.grandTotalPaise !== invoice.grandTotalPaise) {
    hasPriceMismatch = true;
    discrepancies.push({
      field: 'grandTotalPaise',
      expected: recomputed.grandTotalPaise,
      actual: invoice.grandTotalPaise,
      notes: 'Invoice grand total does not match server-calculated total.',
    });
  }

  let matchStatus = THREE_WAY_MATCH_STATUS.MATCHED;
  if (discrepancies.length > 0) {
    if (hasQtyMismatch && hasPriceMismatch) {
      matchStatus = THREE_WAY_MATCH_STATUS.MISMATCH_BOTH;
    } else if (hasPriceMismatch) {
      matchStatus = THREE_WAY_MATCH_STATUS.MISMATCH_PRICE;
    } else {
      matchStatus = THREE_WAY_MATCH_STATUS.MISMATCH_QUANTITY;
    }
  }

  return {
    matchStatus,
    discrepancies,
    tolerances: { priceTolerancePaise, qtyTolerance },
    receiptIds: receipts.map((r) => r._id),
  };
}
