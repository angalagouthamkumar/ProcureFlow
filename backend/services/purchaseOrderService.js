import Product from '../models/Product.js';
import { ApiError } from '../utils/apiResponse.js';
import {
  calculateDocumentTotals,
  splitGstComponents,
} from '../utils/calculateTotals.js';
import { PURCHASE_ORDER_STATUS } from '../utils/constants.js';

export const PO_TRANSITIONS = Object.freeze({
  [PURCHASE_ORDER_STATUS.DRAFT]: [
    PURCHASE_ORDER_STATUS.PENDING,
    PURCHASE_ORDER_STATUS.CANCELLED,
  ],
  [PURCHASE_ORDER_STATUS.PENDING]: [
    PURCHASE_ORDER_STATUS.APPROVED,
    PURCHASE_ORDER_STATUS.CANCELLED,
  ],
  [PURCHASE_ORDER_STATUS.APPROVED]: [
    PURCHASE_ORDER_STATUS.SENT,
    PURCHASE_ORDER_STATUS.CANCELLED,
  ],
  [PURCHASE_ORDER_STATUS.SENT]: [
    PURCHASE_ORDER_STATUS.CONFIRMED,
    PURCHASE_ORDER_STATUS.CANCELLED,
  ],
  [PURCHASE_ORDER_STATUS.CONFIRMED]: [
    PURCHASE_ORDER_STATUS.SHIPPED,
    PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
    PURCHASE_ORDER_STATUS.DELIVERED,
    PURCHASE_ORDER_STATUS.CANCELLED,
  ],
  [PURCHASE_ORDER_STATUS.SHIPPED]: [
    PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
    PURCHASE_ORDER_STATUS.DELIVERED,
  ],
  [PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED]: [
    PURCHASE_ORDER_STATUS.PARTIALLY_DELIVERED,
    PURCHASE_ORDER_STATUS.DELIVERED,
    PURCHASE_ORDER_STATUS.COMPLETED, // Only with documented authorized exception
  ],
  [PURCHASE_ORDER_STATUS.DELIVERED]: [
    PURCHASE_ORDER_STATUS.COMPLETED,
  ],
  [PURCHASE_ORDER_STATUS.COMPLETED]: [],
  [PURCHASE_ORDER_STATUS.CANCELLED]: [],
});

export function assertPoTransitionAllowed(fromStatus, toStatus) {
  const allowed = PO_TRANSITIONS[fromStatus] || [];
  if (!allowed.includes(toStatus)) {
    throw ApiError.conflict(
      `Invalid purchase order transition from "${fromStatus}" to "${toStatus}".`,
      [],
      'INVALID_STATUS_TRANSITION'
    );
  }
}

export async function buildPurchaseOrderItemsAndTotals({
  rawItems,
  shippingChargesPaise = 0,
  isInterState = false,
  session = null,
}) {
  const productIds = [...new Set(rawItems.map((i) => i.product).filter(Boolean).map(String))];
  const productsMap = new Map();

  if (productIds.length > 0) {
    const query = Product.find({ _id: { $in: productIds } });
    if (session) query.session(session);
    const products = await query;
    for (const p of products) {
      productsMap.set(p._id.toString(), p);
    }
  }

  const computed = calculateDocumentTotals({
    items: rawItems.map((item) => ({
      quantity: item.quantity,
      unitPricePaise: item.unitPricePaise,
      discountPaise: item.discountPaise || 0,
      gstRatePercent: item.gstRate ?? (item.product ? productsMap.get(String(item.product))?.gstRate ?? 0 : 0),
    })),
    shippingChargesPaise,
  });

  const items = rawItems.map((raw, idx) => {
    const product = raw.product ? productsMap.get(String(raw.product)) : null;
    if (raw.product && !product?.isActive) throw ApiError.badRequest('Order product is missing or inactive.');
    const lineTotals = computed.items[idx];
    const gstRate = raw.gstRate ?? product?.gstRate ?? 0;
    const gstSplit = splitGstComponents({
      taxAmountPaise: lineTotals.taxAmountPaise,
      isInterState,
    });

    return {
      product: product ? product._id : null,
      skuSnapshot: raw.skuSnapshot || product?.sku || '',
      nameSnapshot: (raw.nameSnapshot || raw.description || product?.name || 'Item').trim(),
      descriptionSnapshot: (raw.descriptionSnapshot || product?.description || raw.description || '').trim(),
      hsnSacCodeSnapshot: raw.hsnSacCodeSnapshot || product?.hsnSacCode || '',
      unitOfMeasurement: raw.unitOfMeasurement || product?.unitOfMeasurement || 'unit',
      quantity: raw.quantity,
      deliveredQuantity: 0,
      unitPricePaise: raw.unitPricePaise,
      discountPaise: lineTotals.discountPaise,
      gstRate,
      cgstPaise: gstSplit.cgstPaise,
      sgstPaise: gstSplit.sgstPaise,
      igstPaise: gstSplit.igstPaise,
      taxAmountPaise: lineTotals.taxAmountPaise,
      taxableAmountPaise: lineTotals.taxableAmountPaise,
      lineTotalPaise: lineTotals.lineTotalPaise,
    };
  });

  return {
    items,
    subtotalPaise: computed.subtotalPaise,
    discountTotalPaise: computed.discountTotalPaise,
    taxTotalPaise: computed.taxTotalPaise,
    shippingChargesPaise: computed.shippingChargesPaise,
    grandTotalPaise: computed.grandTotalPaise,
  };
}
