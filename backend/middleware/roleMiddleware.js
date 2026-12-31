import { ApiError } from '../utils/apiResponse.js';
import { ROLES } from '../utils/constants.js';

/**
 * Deny-by-default role-based access control middleware.
 */
export function authorize(...allowedRoles) {
  const allowedSet = new Set(allowedRoles.flat());

  return function roleGuard(req, _res, next) {
    if (!req.user || !req.auth) {
      return next(ApiError.unauthorized('Authentication is required.'));
    }
    if (allowedSet.size === 0 || !allowedSet.has(req.user.role)) {
      return next(
        ApiError.forbidden('You do not have permission to access this resource.', 'ROLE_FORBIDDEN')
      );
    }
    return next();
  };
}

export const requireAdmin = authorize(ROLES.ADMIN);

/**
 * Helper to verify department-level access boundary.
 * Returns true if the actor is allowed to access the target department.
 */
export function canAccessDepartment(auth, targetDepartmentId, bypassRoles = [ROLES.ADMIN, ROLES.FINANCE_OFFICER, ROLES.PROCUREMENT_OFFICER]) {
  if (!auth) return false;
  if (bypassRoles.includes(auth.role)) return true;
  if (!targetDepartmentId || !auth.departmentId) return false;
  return String(auth.departmentId) === String(targetDepartmentId);
}

/**
 * Helper to verify supplier-level ownership boundary.
 * Returns true if the actor is allowed to access the target supplier.
 */
export function canAccessSupplier(auth, targetSupplierId, bypassRoles = [ROLES.ADMIN, ROLES.PROCUREMENT_OFFICER, ROLES.FINANCE_OFFICER]) {
  if (!auth) return false;
  if (bypassRoles.includes(auth.role)) return true;
  if (auth.role === ROLES.SUPPLIER && targetSupplierId && auth.supplierId) {
    return String(auth.supplierId) === String(targetSupplierId);
  }
  return false;
}
