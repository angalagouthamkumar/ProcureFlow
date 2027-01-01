import { QUOTATION_STATUS, SUPPLIER_STATUS } from '../utils/constants.js';

export const DEFAULT_RECOMMENDATION_WEIGHTS = Object.freeze({
  price: 0.35,
  rating: 0.2,
  onTimeDelivery: 0.2,
  leadTime: 0.15,
  completionRate: 0.1,
});

function buildRequirementMap(purchaseRequest) {
  const map = new Map();
  for (const item of purchaseRequest.items || []) {
    const key = item.product
      ? `p:${String(item.product._id || item.product)}`
      : `d:${String(item.description || '').trim().toLowerCase()}`;
    map.set(key, (map.get(key) || 0) + Number(item.quantity || 0));
  }
  return map;
}

function evaluateQuotationCompleteness(quotation, reqMap) {
  if (reqMap.size === 0) return { isComplete: true, coverageRatio: 1, missingKeys: [], qtyMismatches: [] };

  const quoteMap = new Map();
  for (const item of quotation.items || []) {
    const key = item.product
      ? `p:${String(item.product._id || item.product)}`
      : `d:${String(item.description || '').trim().toLowerCase()}`;
    quoteMap.set(key, (quoteMap.get(key) || 0) + Number(item.quantity || 0));
  }

  let matchedCount = 0;
  const missingKeys = [];
  const qtyMismatches = [];

  for (const [key, reqQty] of reqMap.entries()) {
    if (!quoteMap.has(key)) {
      missingKeys.push(key);
      continue;
    }
    const quotedQty = quoteMap.get(key);
    if (Math.abs(quotedQty - reqQty) > 1e-6) {
      qtyMismatches.push({ key, requiredQuantity: reqQty, quotedQuantity: quotedQty });
    } else {
      matchedCount += 1;
    }
  }

  const coverageRatio = Number((matchedCount / reqMap.size).toFixed(4));
  const isComplete = quoteMap.size === reqMap.size && missingKeys.length === 0 && qtyMismatches.length === 0;
  return { isComplete, coverageRatio, missingKeys, qtyMismatches };
}

export function coversRequest(request, items) {
  return evaluateQuotationCompleteness({ items }, buildRequirementMap(request)).isComplete;
}

function clamp0to100(val) {
  return Math.max(0, Math.min(100, Number(val.toFixed(2))));
}

/**
 * Deterministic, explainable weighted supplier quotation recommendation engine.
 * NOTE: This is NOT a trained machine-learning model; it computes transparent normalized
 * scores over live MongoDB supplier and quotation records.
 */
export function rankQuotations({
  purchaseRequest,
  quotations = [],
  weights = DEFAULT_RECOMMENDATION_WEIGHTS,
  now = new Date(),
}) {
  const reqMap = buildRequirementMap(purchaseRequest);
  const reqCurrency = String(purchaseRequest.currency || 'INR').toUpperCase();

  const evaluated = [];
  const excluded = [];

  for (const quotation of quotations) {
    const supplier = quotation.supplier;
    const reasons = [];

    if (!supplier || supplier.status !== SUPPLIER_STATUS.ACTIVE) {
      reasons.push(`Supplier is ${supplier?.status || 'unavailable'}.`);
    }
    if (
      [QUOTATION_STATUS.EXPIRED, QUOTATION_STATUS.REJECTED, QUOTATION_STATUS.WITHDRAWN, QUOTATION_STATUS.DRAFT].includes(
        quotation.status
      )
    ) {
      reasons.push(`Quotation status "${quotation.status}" is not eligible for ranking.`);
    }
    if (quotation.validUntil && new Date(quotation.validUntil) < now) {
      reasons.push('Quotation has expired.');
    }
    if (String(quotation.currency || 'INR').toUpperCase() !== reqCurrency) {
      reasons.push(`Currency ${quotation.currency} does not match request currency ${reqCurrency}.`);
    }

    const completeness = evaluateQuotationCompleteness(quotation, reqMap);

    if (reasons.length > 0) {
      excluded.push({
        quotationId: quotation._id,
        quotationNumber: quotation.quotationNumber,
        supplierId: supplier?._id || null,
        supplierName: supplier?.companyName || 'Unknown',
        exclusionReasons: reasons,
        completeness,
      });
      continue;
    }

    evaluated.push({ quotation, supplier, completeness });
  }

  // Only compare prices across COMPLETE equivalent quotations
  const completePool = evaluated.filter((e) => e.completeness.isComplete);
  const comparablePrices = completePool.map((e) => e.quotation.totalAmountPaise);
  const comparableLeads = evaluated.map((e) => e.quotation.estimatedDeliveryDays ?? e.supplier.estimatedLeadTimeDays ?? 30);

  const minPrice = comparablePrices.length > 0 ? Math.min(...comparablePrices) : null;
  const maxPrice = comparablePrices.length > 0 ? Math.max(...comparablePrices) : null;
  const minLead = comparableLeads.length > 0 ? Math.min(...comparableLeads) : null;
  const maxLead = comparableLeads.length > 0 ? Math.max(...comparableLeads) : null;

  const ranked = evaluated.map(({ quotation, supplier, completeness }) => {
    const totalOrders = supplier.totalOrders || 0;
    const completedOrders = supplier.completedOrders || 0;
    const delayedOrders = supplier.delayedOrders || 0;
    const hasHistory = totalOrders >= 1;
    const hasVerifiedRating = (supplier.rating || 0) > 0;

    // 1. Price competitiveness (0-100): lower price scores higher; incomplete quotes cannot win on price
    let priceScore = 0;
    if (completeness.isComplete && minPrice !== null) {
      if (maxPrice === minPrice) {
        priceScore = 100;
      } else {
        priceScore = clamp0to100(((maxPrice - quotation.totalAmountPaise) / (maxPrice - minPrice)) * 100);
      }
    }

    // 2. Supplier rating (0-100): unrated suppliers receive neutral 50 (not 100 or 0)
    const ratingScore = hasVerifiedRating
      ? clamp0to100((supplier.rating / 5) * 100)
      : 50;

    // 3. On-time delivery (0-100): uses actual completed vs delayed orders; new suppliers get neutral 50
    const onTimeDeliveryScore =
      completedOrders > 0
        ? clamp0to100((Math.max(0, completedOrders - delayedOrders) / completedOrders) * 100)
        : 50;

    // 4. Lead time (0-100): shorter lead time scores higher
    const leadDays = quotation.estimatedDeliveryDays ?? supplier.estimatedLeadTimeDays ?? 30;
    let leadTimeScore = 100;
    if (minLead !== null && maxLead !== null && maxLead !== minLead) {
      leadTimeScore = clamp0to100(((maxLead - leadDays) / (maxLead - minLead)) * 100);
    }

    // 5. Completion rate (0-100): new suppliers get neutral 50
    const completionRateScore = hasHistory
      ? clamp0to100((completedOrders / totalOrders) * 100)
      : 50;

    let weightedScore =
      priceScore * weights.price +
      ratingScore * weights.rating +
      onTimeDeliveryScore * weights.onTimeDelivery +
      leadTimeScore * weights.leadTime +
      completionRateScore * weights.completionRate;

    // Penalize incomplete quotations explicitly so they cannot mislead rankings
    if (!completeness.isComplete) {
      weightedScore *= Math.max(0.2, completeness.coverageRatio * 0.6);
    }

    const totalScore = Number(weightedScore.toFixed(2));

    const confidence =
      completeness.isComplete && totalOrders >= 5 && hasVerifiedRating
        ? 'high'
        : completeness.isComplete && (hasHistory || hasVerifiedRating)
          ? 'medium'
          : 'low';

    const explanationParts = [];
    if (completeness.isComplete) {
      explanationParts.push(
        minPrice === quotation.totalAmountPaise
          ? 'Lowest comparable total quoted price.'
          : `Quoted ${quotation.totalAmountPaise - minPrice} paise above lowest comparable offer.`
      );
    } else {
      explanationParts.push(
        `Incomplete quotation (${Math.round(completeness.coverageRatio * 100)}% item/quantity coverage); penalized and excluded from price baseline.`
      );
    }

    if (hasHistory) {
      explanationParts.push(
        `Established supplier history (${completedOrders}/${totalOrders} completed, ${delayedOrders} delayed).`
      );
    } else {
      explanationParts.push(
        'Newly registered supplier with no historical order data (neutral 50/100 baseline applied for performance metrics).'
      );
    }

    explanationParts.push(
      hasVerifiedRating
        ? `Supplier rating: ${supplier.rating}/5.`
        : 'No verified supplier rating yet (neutral 50/100 baseline).'
    );
    explanationParts.push(`Estimated delivery: ${leadDays} day(s).`);

    return {
      quotationId: quotation._id,
      quotationNumber: quotation.quotationNumber,
      supplier: {
        id: supplier._id,
        companyName: supplier.companyName,
        supplierCode: supplier.supplierCode,
        rating: supplier.rating,
        totalOrders,
        completedOrders,
        delayedOrders,
        isNewSupplier: !hasHistory,
      },
      currency: quotation.currency,
      subtotalPaise: quotation.subtotalPaise,
      discountTotalPaise: quotation.discountTotalPaise || 0,
      taxTotalPaise: quotation.taxTotalPaise || 0,
      shippingChargesPaise: quotation.shippingChargesPaise || 0,
      totalAmountPaise: quotation.totalAmountPaise,
      estimatedDeliveryDays: leadDays,
      paymentTerms: quotation.paymentTerms,
      validUntil: quotation.validUntil,
      status: quotation.status,
      completeness,
      confidence,
      scoreBreakdown: {
        price: { score: priceScore, weight: weights.price },
        rating: { score: ratingScore, weight: weights.rating },
        onTimeDelivery: { score: onTimeDeliveryScore, weight: weights.onTimeDelivery },
        leadTime: { score: leadTimeScore, weight: weights.leadTime },
        completionRate: { score: completionRateScore, weight: weights.completionRate },
      },
      totalScore,
      explanation: explanationParts.join(' '),
    };
  });

  // Deterministic tie-breaking: complete first, higher score, lower price, shorter lead time, quotationNumber asc
  ranked.sort((a, b) => {
    if (a.completeness.isComplete !== b.completeness.isComplete) {
      return a.completeness.isComplete ? -1 : 1;
    }
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (a.totalAmountPaise !== b.totalAmountPaise) return a.totalAmountPaise - b.totalAmountPaise;
    if (a.estimatedDeliveryDays !== b.estimatedDeliveryDays) {
      return a.estimatedDeliveryDays - b.estimatedDeliveryDays;
    }
    return String(a.quotationNumber).localeCompare(String(b.quotationNumber));
  });

  return {
    algorithm: 'deterministic_weighted_scoring_v1',
    weights,
    ranked: ranked.map((entry, idx) => ({ rank: idx + 1, ...entry })),
    excluded,
  };
}
