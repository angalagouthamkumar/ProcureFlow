import Budget from '../models/Budget.js';
import { ApiError } from '../utils/apiResponse.js';
import { BUDGET_STATUS } from '../utils/constants.js';
import { assertNonNegativePaise, isPositiveSafeInteger } from '../utils/calculateTotals.js';

/**
 * Computes remaining and utilized budget figures in integer paise.
 */
export function computeBudgetSummary(budget) {
  const allocated = budget.allocatedAmountPaise || 0;
  const committed = budget.committedAmountPaise || 0;
  const spent = budget.spentAmountPaise || 0;
  const utilized = committed + spent;
  const remaining = Math.max(0, allocated - utilized);

  return {
    budgetId: budget._id,
    currency: budget.currency,
    allocatedAmountPaise: allocated,
    committedAmountPaise: committed,
    spentAmountPaise: spent,
    utilizedAmountPaise: utilized,
    remainingAmountPaise: remaining,
    status: budget.status,
  };
}

/**
 * Checks whether an active budget has sufficient remaining funds for a requested amount.
 */
export async function checkAvailableBudget({ budgetId, requiredAmountPaise, session = null }) {
  assertNonNegativePaise(requiredAmountPaise, 'requiredAmountPaise');

  const query = Budget.findById(budgetId);
  if (session) query.session(session);
  const budget = await query;

  if (!budget) {
    throw ApiError.notFound('Budget not found.');
  }

  const summary = computeBudgetSummary(budget);
  const isActive = budget.status === BUDGET_STATUS.ACTIVE;
  const hasSufficientFunds = isActive && summary.remainingAmountPaise >= requiredAmountPaise;

  return {
    ...summary,
    requiredAmountPaise,
    hasSufficientFunds,
  };
}

/**
 * Phase 2 service convention: atomically reserves funds against an active budget.
 * Uses conditional MongoDB $expr guard to prevent race-condition over-commitment.
 */
export async function reserveBudget({ budgetId, amountPaise, session = null }) {
  if (!isPositiveSafeInteger(amountPaise)) {
    throw ApiError.badRequest('Reservation amount must be a positive integer in paise.');
  }

  const updated = await Budget.findOneAndUpdate(
    {
      _id: budgetId,
      status: BUDGET_STATUS.ACTIVE,
      $expr: {
        $gte: [
          {
            $subtract: [
              '$allocatedAmountPaise',
              { $add: ['$committedAmountPaise', '$spentAmountPaise'] },
            ],
          },
          amountPaise,
        ],
      },
    },
    { $inc: { __v: 1, committedAmountPaise: amountPaise } },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw ApiError.conflict('Insufficient available budget or budget is not active.');
  }

  return computeBudgetSummary(updated);
}

/**
 * Phase 2 service convention: atomically releases previously reserved (committed) funds.
 */
export async function releaseBudgetReservation({ budgetId, amountPaise, session = null }) {
  if (!isPositiveSafeInteger(amountPaise)) {
    throw ApiError.badRequest('Release amount must be a positive integer in paise.');
  }

  const updated = await Budget.findOneAndUpdate(
    {
      _id: budgetId,
      committedAmountPaise: { $gte: amountPaise },
    },
    { $inc: { __v: 1, committedAmountPaise: -amountPaise } },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw ApiError.conflict('Cannot release more budget than is currently committed.');
  }

  return computeBudgetSummary(updated);
}

/**
 * Phase 2 service convention: atomically records finalized expenditure,
 * optionally converting part/all of a prior commitment into spent funds.
 */
export async function recordBudgetExpenditure({
  budgetId,
  amountPaise,
  releaseCommittedPaise = 0,
  session = null,
}) {
  if (!isPositiveSafeInteger(amountPaise)) {
    throw ApiError.badRequest('Expenditure amount must be a positive integer in paise.');
  }
  assertNonNegativePaise(releaseCommittedPaise, 'releaseCommittedPaise');

  const netAdditionalNeeded = amountPaise - releaseCommittedPaise;
  const conditions = {
    _id: budgetId,
    committedAmountPaise: { $gte: releaseCommittedPaise },
  };

  if (netAdditionalNeeded > 0) {
    conditions.$expr = {
      $gte: [
        {
          $subtract: [
            '$allocatedAmountPaise',
            { $add: ['$committedAmountPaise', '$spentAmountPaise'] },
          ],
        },
        netAdditionalNeeded,
      ],
    };
  }

  const updated = await Budget.findOneAndUpdate(
    conditions,
    {
      $inc: {
        __v: 1,
        committedAmountPaise: -releaseCommittedPaise,
        spentAmountPaise: amountPaise,
      },
    },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw ApiError.conflict('Unable to record expenditure due to insufficient available or committed budget.');
  }

  return computeBudgetSummary(updated);
}

/**
 * Finds an active budget covering the given department, currency, and date.
 */
export async function findEligibleBudgetForDepartment({
  departmentId,
  currency = 'INR',
  effectiveDate = new Date(),
  budgetId = null,
  session = null,
}) {
  const filter = {
    department: departmentId,
    currency: String(currency).toUpperCase(),
    status: BUDGET_STATUS.ACTIVE,
    startDate: { $lte: effectiveDate },
    endDate: { $gte: effectiveDate },
  };
  if (budgetId) {
    filter._id = budgetId;
  }

  const query = Budget.findOne(filter).sort({ endDate: 1 });
  if (session) query.session(session);
  return query;
}

/**
 * Atomically reconciles an existing reservation from previousReservedPaise to targetReservedPaise.
 * Avoids double-reservation when converting an approved PR into a PO.
 */
export async function reconcileBudgetReservation({
  budgetId,
  previousReservedPaise = 0,
  targetReservedPaise = 0,
  session = null,
}) {
  assertNonNegativePaise(previousReservedPaise, 'previousReservedPaise');
  assertNonNegativePaise(targetReservedPaise, 'targetReservedPaise');

  const delta = targetReservedPaise - previousReservedPaise;
  if (delta === 0) {
    const q = Budget.findById(budgetId);
    if (session) q.session(session);
    const existing = await q;
    if (!existing) throw ApiError.notFound('Budget not found.');
    return { ...computeBudgetSummary(existing), deltaPaise: 0 };
  }

  if (delta > 0) {
    const summary = await reserveBudget({ budgetId, amountPaise: delta, session });
    return { ...summary, deltaPaise: delta };
  }

  const summary = await releaseBudgetReservation({
    budgetId,
    amountPaise: Math.abs(delta),
    session,
  });
  return { ...summary, deltaPaise: delta };
}

/**
 * Reverses a previously recorded expenditure and optionally restores commitment atomically.
 */
export async function reverseBudgetExpenditure({
  budgetId,
  amountPaise,
  restoreCommittedPaise = 0,
  session = null,
}) {
  if (!isPositiveSafeInteger(amountPaise)) {
    throw ApiError.badRequest('Reversal amount must be a positive integer in paise.');
  }
  assertNonNegativePaise(restoreCommittedPaise, 'restoreCommittedPaise');

  const updated = await Budget.findOneAndUpdate(
    {
      _id: budgetId,
      spentAmountPaise: { $gte: amountPaise },
    },
    {
      $inc: {
        __v: 1,
        spentAmountPaise: -amountPaise,
        committedAmountPaise: restoreCommittedPaise,
      },
    },
    { returnDocument: 'after', session }
  );

  if (!updated) {
    throw ApiError.conflict('Cannot reverse more expenditure than is currently recorded.');
  }

  return computeBudgetSummary(updated);
}
