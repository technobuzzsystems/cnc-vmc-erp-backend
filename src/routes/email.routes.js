const express = require('express');
const router = express.Router();
const emailController = require('../controllers/email.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

router.get('/settings', authorize('email.settings.manage'), emailController.getSettings);
router.put('/settings', authorize('email.settings.manage'), emailController.updateSettings);
router.get('/smtp/verify', authorize('email.settings.manage'), emailController.verifySmtp);
router.post('/reminders/run', authorize('email.settings.manage'), emailController.runReminders);
router.post('/reminders/manual', authorize('email.settings.manage', 'customers.view'), emailController.sendManualReminder);
router.post('/dispatch/:routeCardId', authorize('email.settings.manage'), emailController.sendDispatchTest);

router.get('/history', authorize('email.history.view'), emailController.listHistory);
router.get('/history/:id', authorize('email.history.view'), emailController.getHistoryById);
router.post('/history/:id/resend', authorize('email.history.resend'), emailController.resend);

module.exports = router;
