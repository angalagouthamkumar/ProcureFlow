import Notification from '../models/Notification.js';
import { ApiError, sendPaginated, sendSuccess } from '../utils/apiResponse.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { parsePagination } from '../utils/queryHelpers.js';

function inbox(user) {
  return {
    recipient: user._id,
    ...(user.accessChangedAt ? { createdAt: { $gt: user.accessChangedAt } } : {}),
  };
}

/**
 * GET /api/v1/notifications
 * Strictly scoped to the authenticated recipient.
 */
export const listNotifications = asyncHandler(async (req, res) => {
  const { page, limit, skip } = parsePagination(req.query);
  const filter = inbox(req.user);

  if (req.query.isRead !== undefined) {
    if (req.query.isRead === 'true') filter.isRead = true;
    else if (req.query.isRead === 'false') filter.isRead = false;
    else throw ApiError.badRequest('isRead filter must be "true" or "false".');
  }

  if (req.query.type) {
    filter.type = String(req.query.type).trim();
  }

  const [items, total] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
    Notification.countDocuments(filter),
  ]);

  return sendPaginated(res, {
    message: 'Notifications retrieved successfully.',
    items,
    page,
    limit,
    total,
  });
});

/**
 * GET /api/v1/notifications/unread-count
 */
export const getUnreadCount = asyncHandler(async (req, res) => {
  const unreadCount = await Notification.countDocuments({
    ...inbox(req.user),
    isRead: false,
  });

  return sendSuccess(res, {
    message: 'Unread notification count retrieved successfully.',
    data: { unreadCount },
  });
});

/**
 * PATCH /api/v1/notifications/:id/read
 */
export const markAsRead = asyncHandler(async (req, res) => {
  const notification = await Notification.findOne({
    _id: req.params.id,
    ...inbox(req.user),
  });

  if (!notification) {
    throw ApiError.notFound('Notification not found.');
  }

  if (!notification.isRead) {
    notification.isRead = true;
    notification.readAt = new Date();
    await notification.save();
  }

  return sendSuccess(res, {
    message: 'Notification marked as read.',
    data: notification,
  });
});

/**
 * PATCH /api/v1/notifications/read-all
 */
export const markAllAsRead = asyncHandler(async (req, res) => {
  const result = await Notification.updateMany(
    { ...inbox(req.user), isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );

  return sendSuccess(res, {
    message: 'All notifications marked as read.',
    data: { modifiedCount: result.modifiedCount || 0 },
  });
});
