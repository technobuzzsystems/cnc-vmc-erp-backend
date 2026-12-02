const adminNotificationService = require('../services/adminNotification.service');

async function getNotifications(req, res) {
  try {
    const limit = parseInt(req.query.limit, 10) || 50;
    const offset = parseInt(req.query.offset, 10) || 0;
    const unreadOnly = req.query.unreadOnly === 'true';

    const data = await adminNotificationService.getNotifications({ limit, offset, unreadOnly });
    res.json(data);
  } catch (error) {
    console.error('[AdminNotificationController] getNotifications error:', error);
    res.status(500).json({ error: 'Failed to fetch notifications' });
  }
}

async function markAsRead(req, res) {
  try {
    const id = req.params.id;
    const notification = await adminNotificationService.markAsRead(id);
    if (!notification) {
      return res.status(404).json({ error: 'Notification not found' });
    }
    res.json({ success: true, notification });
  } catch (error) {
    console.error('[AdminNotificationController] markAsRead error:', error);
    res.status(500).json({ error: 'Failed to mark notification as read' });
  }
}

async function markAllAsRead(req, res) {
  try {
    await adminNotificationService.markAllAsRead();
    res.json({ success: true });
  } catch (error) {
    console.error('[AdminNotificationController] markAllAsRead error:', error);
    res.status(500).json({ error: 'Failed to mark notifications as read' });
  }
}

module.exports = {
  getNotifications,
  markAsRead,
  markAllAsRead,
};
