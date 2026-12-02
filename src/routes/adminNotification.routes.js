const express = require('express');
const router = express.Router();
const adminNotificationController = require('../controllers/adminNotification.controller');
const { authenticateToken, requireRole } = require('../middleware/auth');

// Note: Ensure that the middleware matches the existing project standards (e.g., role checks).
// We'll restrict these to 'ADMIN' or you can use a generic requireAuth if appropriate.
// Since these are "Admin Notifications", we can restrict to ADMIN for now, or just require authentication
// and let the frontend filter, but role middleware is safer.
const adminOnly = [authenticateToken, requireRole(['ADMIN'])];

router.get('/', adminOnly, adminNotificationController.getNotifications);
router.put('/mark-all-read', adminOnly, adminNotificationController.markAllAsRead);
router.put('/:id/read', adminOnly, adminNotificationController.markAsRead);

module.exports = router;
