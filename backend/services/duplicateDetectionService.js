import PurchaseRequest from '../models/PurchaseRequest.js';
import { PURCHASE_REQUEST_STATUS, ROLES } from '../utils/constants.js';

const DEFAULT_WINDOW_DAYS = 30;
const SIMILARITY_THRESHOLD = 0.5;

function canonicalizeItems(items = []) {
  const map = new Map();
  for (const item of items) {
    const key = item.product
      ? `p:${String(item.product)}`
      : `d:${String(item.description || '').trim().toLowerCase()}`;
    const prev = map.get(key) || 0;
    map.set(key, prev + Number(item.quantity || 0));
  }
  return map;
}

function compareCanonicalItemSets(setA, setB) {
  if (setA.size === 0 || setB.size === 0) {
    return { isExact: false, score: 0 };
  }

  let intersection = 0;
  let exactQtyMatches = 0;
  const allKeys = new Set([...setA.keys(), ...setB.keys()]);

  for (const key of allKeys) {
    if (setA.has(key) && setB.has(key)) {
      intersection += 1;
      if (Math.abs(setA.get(key) - setB.get(key)) < 1e-6) {
        exactQtyMatches += 1;
      }
    }
  }

  const jaccard = intersection / allKeys.size;
  const isExact = setA.size === setB.size && exactQtyMatches === setA.size;
  const qtyBonus = intersection > 0 ? (exactQtyMatches / intersection) * 0.25 : 0;
  const score = Math.min(100, Math.round((jaccard * 0.75 + qtyBonus) * 100));

  return { isExact, score };
}

/**
 * Detects exact or potentially similar recent purchase requests in the same department.
 * Only surfaces requests within the caller's permitted visibility.
 */
export async function detectDuplicatePurchaseRequests({
  departmentId,
  requestedById,
  userRole,
  items = [],
  requiredDeliveryDate = null,
  excludeRequestId = null,
  windowDays = DEFAULT_WINDOW_DAYS,
}) {
  const since = new Date(Date.now() - windowDays * 24 * 60 * 60 * 1000);
  const filter = {
    department: departmentId,
    status: {
      $in: [
        PURCHASE_REQUEST_STATUS.DRAFT,
        PURCHASE_REQUEST_STATUS.PENDING,
        PURCHASE_REQUEST_STATUS.APPROVED,
        PURCHASE_REQUEST_STATUS.ORDERED,
      ],
    },
    createdAt: { $gte: since },
  };

  if (excludeRequestId) {
    filter._id = { $ne: excludeRequestId };
  }

  // Employees only see duplicates among their own requests (no cross-user disclosure)
  if (userRole === ROLES.EMPLOYEE) {
    filter.requestedBy = requestedById;
  }

  const candidates = await PurchaseRequest.find(filter)
    .select('requestNumber title status requestedBy items requiredDeliveryDate createdAt estimatedTotalPaise')
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();

  const targetCanonical = canonicalizeItems(items);
  const targetDeliveryMs = requiredDeliveryDate ? new Date(requiredDeliveryDate).getTime() : null;

  const matches = [];
  for (const candidate of candidates) {
    const candidateCanonical = canonicalizeItems(candidate.items);
    const { isExact, score } = compareCanonicalItemSets(targetCanonical, candidateCanonical);

    const sameDeliveryWindow =
      targetDeliveryMs && candidate.requiredDeliveryDate
        ? Math.abs(targetDeliveryMs - new Date(candidate.requiredDeliveryDate).getTime()) <=
          7 * 24 * 60 * 60 * 1000
        : false;

    const adjustedScore = isExact
      ? 100
      : Math.min(99, score + (sameDeliveryWindow ? 10 : 0));

    if (isExact || adjustedScore >= SIMILARITY_THRESHOLD * 100) {
      matches.push({
        purchaseRequest: candidate._id,
        requestNumber: candidate.requestNumber,
        title: candidate.title,
        status: candidate.status,
        similarityType: isExact ? 'exact' : 'similar',
        score: adjustedScore,
        sameDeliveryWindow,
        createdAt: candidate.createdAt,
      });
    }
  }

  matches.sort((a, b) => b.score - a.score);
  return matches.slice(0, 10);
}
