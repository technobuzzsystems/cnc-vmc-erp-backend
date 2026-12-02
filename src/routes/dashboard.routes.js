const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboard.controller');
const { authenticateToken, authorize } = require('../middleware/auth');

router.use(authenticateToken);

router.get('/designer', authorize('jobcards.create', 'inquiries.view'), dashboardController.getDesignerDashboard);
router.get('/admin', dashboardController.getAdminDashboard);

module.exports = router;
