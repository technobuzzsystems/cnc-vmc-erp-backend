const jwt = require('jsonwebtoken');
require('../config/loadEnv');

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_laser_erp_jwt_key_2026';
const authorizationService = require('../services/authorization.service');

function authenticateToken(req, res, next) {
  const authHeader = req.headers['authorization'];
  const token = authHeader && authHeader.split(' ')[1];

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

function normalizeRoleKey(value) {
  return String(value || '').trim().toLowerCase().replace(/[\s_-]+/g, '');
}

function requireRole(allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Unauthorized' });
    }

    const userKeys = [req.user.role, req.user.role_code].map(normalizeRoleKey).filter(Boolean);
    const allowedKeys = (Array.isArray(allowedRoles) ? allowedRoles : [allowedRoles]).map(normalizeRoleKey);

    if (allowedKeys.some((role) => userKeys.includes(role))) {
      next();
    } else {
      res.status(403).json({ error: 'Access denied: insufficient permissions' });
    }
  };
}

function authorize(...requiredPermissionCodes) {
  return async (req, res, next) => {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      if (!req.user.role_id) {
        return res.status(403).json({ error: 'Access denied: No role assigned' });
      }

      if (requiredPermissionCodes.length === 0) {
        return res.status(500).json({ error: 'Authorization misconfigured: permission code required' });
      }

      const rolePermissions = await authorizationService.getRolePermissionCodes(req.user.role_id);
      const normalizedRequired = requiredPermissionCodes.map(
        (code) => String(code).trim().toLowerCase()
      );
      const hasPermission = normalizedRequired.some((code) => rolePermissions.has(code));

      if (hasPermission) {
        return next();
      }

      return res.status(403).json({ error: 'Access denied: insufficient permissions' });
    } catch (error) {
      console.error('Permission check error:', error);
      return res.status(500).json({ error: 'Internal server error during authorization' });
    }
  };
}

module.exports = {
  authenticateToken,
  requireRole,
  authorize,
  requirePermission: authorize,
};
