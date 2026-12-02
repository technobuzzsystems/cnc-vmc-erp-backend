const chatService = require('../services/chat.service');

exports.processMessage = async (req, res, next) => {
  try {
    const { message, sessionId, history, language } = req.body;

    if (!message || typeof message !== 'string' || message.trim().length === 0) {
      return res.status(400).json({ error: 'Message is required and must be a non-empty string.' });
    }

    if (message.length > 2000) {
      return res.status(400).json({ error: 'Message exceeds the maximum length of 2000 characters.' });
    }

    // req.user is populated by authenticateToken
    // req.user.role is verified by requireRole(['Admin']) in the route
    const userContext = {
      id: req.user.id,
      username: req.user.username,
      role: req.user.role,
      role_id: req.user.role_id,
    };

    const reply = await chatService.processMessage(message, userContext, history, language);

    // Audit log stub
    console.log(`[Audit] Admin User ${userContext.username} (ID: ${userContext.id}) sent chat message.`);

    res.status(200).json({ reply, sessionId });
  } catch (error) {
    console.error('[ChatController] processMessage error:', error);
    next(error);
  }
};
