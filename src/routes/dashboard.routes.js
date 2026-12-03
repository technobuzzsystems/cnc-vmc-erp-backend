const express = require('express');
const router = express.Router();
const dashboardController = require('../controllers/dashboard.controller');
const { authenticateToken } = require('../middleware/auth');

router.use(authenticateToken);

router.get('/admin', dashboardController.getAdminDashboard);

module.exports = router;
