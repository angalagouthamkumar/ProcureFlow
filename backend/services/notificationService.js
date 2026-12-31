import Notification from '../models/Notification.js';
import User from '../models/User.js';
import { NOTIFICATION_TYPES, USER_STATUS } from '../utils/constants.js';

/**
 * Creates a persistent in-app notification with optional deduplication window
 * to prevent alert flooding.
 */
export async function createNotification({
  recipient,
  title,
  message,
  type = NOTIFICATION_TYPES.INFO,
  relatedEntityType = undefined,
  relatedEntityId = null,
  dedupeWindowMinutes = 0,
  session = null,
} = {}) {
  if (!recipient || !title || !message) return null;

  if (dedupeWindowMinutes > 0 && relatedEntityId) {
    const since = new Date(Date.now() - dedupeWindowMinutes * 60 * 1000);
    const dedupeQuery = Notification.findOne({
      recipient,
      type,
      relatedEntityType,
      relatedEntityId,
      createdAt: { $gte: since },
    });
    if (session) dedupeQuery.session(session);
    const existing = await dedupeQuery;
    if (existing) return null;
  }

  const payload = {
    recipient,
    title: String(title).trim().slice(0, 160),
    message: String(message).trim().slice(0, 1000),
    type,
    relatedEntityType,
    relatedEntityId,
    isRead: false,
    readAt: null,
  };

  if (session) {
    const [created] = await Notification.create([payload], { session });
    return created;
  }

  return Notification.create(payload);
}

/**
 * Delivers an in-app notification to all active users matching specified roles
 * (optionally scoped to a department or supplier).
 */
export async function notifyRoles({
  roles = [],
  departmentId = null,
  supplierId = null,
  excludeUserIds = [],
  title,
  message,
  type = NOTIFICATION_TYPES.INFO,
  relatedEntityType = undefined,
  relatedEntityId = null,
  dedupeWindowMinutes = 0,
  session = null,
} = {}) {
  if (!Array.isArray(roles) || roles.length === 0) return [];

  const filter = {
    role: { $in: roles },
    status: USER_STATUS.ACTIVE,
  };
  if (departmentId) filter.department = departmentId;
  if (supplierId) filter.supplier = supplierId;
  if (excludeUserIds.length > 0) {
    filter._id = { $nin: excludeUserIds.filter(Boolean) };
  }

  const query = User.find(filter).select('_id').lean();
  if (session) query.session(session);
  const recipients = await query;

  const created = [];
  for (const user of recipients) {
    const note = await createNotification({
      recipient: user._id,
      title,
      message,
      type,
      relatedEntityType,
      relatedEntityId,
      dedupeWindowMinutes,
      session,
    });
    if (note) created.push(note);
  }
  return created;
}
