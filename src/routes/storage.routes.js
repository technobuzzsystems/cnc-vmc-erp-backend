const express = require('express');
const jwt = require('jsonwebtoken');
const router = express.Router();
const storageService = require('../services/storage.service');
const { isS3StorageKey, isLocalUploadPath } = require('../utils/storageHelpers');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_laser_erp_jwt_key_2026';

function authenticateFileAccess(req, res, next) {
  const authHeader = req.headers.authorization;
  const headerToken = authHeader && authHeader.split(' ')[1];
  const queryToken = typeof req.query.token === 'string' ? req.query.token : null;
  const token = headerToken || queryToken;

  if (!token) {
    return res.status(401).json({ error: 'Access token required' });
  }

  jwt.verify(token, JWT_SECRET, (err, user) => {
    if (err) {
      const expired = err.name === 'TokenExpiredError';
      return res.status(expired ? 401 : 403).json({
        error: expired ? 'Access token expired' : 'Invalid access token',
        code: expired ? 'ACCESS_TOKEN_EXPIRED' : 'ACCESS_TOKEN_INVALID',
      });
    }
    req.user = user;
    next();
  });
}

router.use(authenticateFileAccess);

router.get('/file', async (req, res) => {
  try {
    const key = String(req.query.key || '').trim();
    if (!key) {
      return res.status(400).json({ error: 'key is required' });
    }

    if (isLocalUploadPath(key)) {
      return res.redirect(key);
    }

    if (!isS3StorageKey(key)) {
      return res.status(400).json({ error: 'Invalid file key' });
    }

    if (!storageService.isS3Enabled()) {
      return res.status(503).json({ error: 'S3 storage is not configured' });
    }

    const signedUrl = await storageService.getSignedDownloadUrl(key);
    return res.redirect(signedUrl);
  } catch (error) {
    return res.status(400).json({ error: error.message || 'Failed to resolve file URL' });
  }
});

module.exports = router;
