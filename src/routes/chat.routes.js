const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chat.controller');
const { authenticateToken, requireRole } = require('../middleware/auth');
const rateLimit = require('express-rate-limit');

// Stricter rate limiter for chat to prevent AI API abuse
const chatLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 30, // Limit each IP to 30 requests per window
  message: { error: 'Too many chat requests from this IP, please try again after 15 minutes' }
});

// Admin-only route guard: Auth + Admin check + Rate limiter
const adminChatOnly = [authenticateToken, requireRole(['Admin']), chatLimiter];

/**
 * @openapi
 * /api/chat/message:
 *   post:
 *     summary: Process AI chatbot message (Admin only)
 *     tags: [Chatbot]
 *     security:
 *       - bearerAuth: []
 */
router.post('/message', adminChatOnly, chatController.processMessage);

module.exports = router;
