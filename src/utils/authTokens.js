const jwt = require('jsonwebtoken');

const ACCESS_TOKEN_EXPIRES_IN = process.env.JWT_ACCESS_EXPIRES_IN || '12h';
const REFRESH_TOKEN_EXPIRES_IN = process.env.JWT_REFRESH_EXPIRES_IN || '60d';
const ACCESS_TOKEN_TTL_SECONDS = Number(process.env.JWT_ACCESS_TTL_SECONDS) || 12 * 60 * 60;
const REFRESH_TOKEN_TTL_MS = Number(process.env.JWT_REFRESH_TTL_MS) || 60 * 24 * 60 * 60 * 1000;

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_laser_erp_jwt_key_2026';
const REFRESH_SECRET = process.env.REFRESH_SECRET || 'super_secret_laser_erp_refresh_key_2026';

function signAccessToken(user, roleName) {
  return jwt.sign(
    {
      id: user.id,
      username: user.username,
      full_name: user.full_name || user.username,
      role: roleName,
      role_id: user.role_id,
      role_code: user.roleRecord?.role_code || user.role_code || null,
      typ: 'access',
    },
    JWT_SECRET,
    { expiresIn: ACCESS_TOKEN_EXPIRES_IN }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      id: user.id,
      typ: 'refresh',
    },
    REFRESH_SECRET,
    { expiresIn: REFRESH_TOKEN_EXPIRES_IN }
  );
}

function verifyRefreshToken(token) {
  return jwt.verify(token, REFRESH_SECRET);
}

function refreshCookieOptions() {
  const isProd = process.env.NODE_ENV === 'production';
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'strict' : 'lax',
    path: '/',
    maxAge: REFRESH_TOKEN_TTL_MS,
  };
}

function setRefreshCookie(res, refreshToken) {
  res.cookie('refreshToken', refreshToken, refreshCookieOptions());
}

function clearRefreshCookie(res) {
  res.clearCookie('refreshToken', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'strict' : 'lax',
    path: '/',
  });
}

function resolveRefreshToken(req) {
  const fromCookie = req.cookies?.refreshToken;
  const fromBody = req.body?.refresh_token || req.body?.refreshToken;
  const fromHeader = req.headers['x-refresh-token'];
  return fromCookie || fromBody || fromHeader || null;
}

function buildAuthTokens(user, roleName) {
  const token = signAccessToken(user, roleName);
  const refreshToken = signRefreshToken(user);
  return { token, refreshToken };
}

function tokenPayload(token, refreshToken) {
  return {
    token,
    access_token: token,
    refresh_token: refreshToken,
    token_type: 'Bearer',
    expires_in: ACCESS_TOKEN_TTL_SECONDS,
  };
}

module.exports = {
  ACCESS_TOKEN_EXPIRES_IN,
  REFRESH_TOKEN_EXPIRES_IN,
  ACCESS_TOKEN_TTL_SECONDS,
  JWT_SECRET,
  REFRESH_SECRET,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  setRefreshCookie,
  clearRefreshCookie,
  resolveRefreshToken,
  buildAuthTokens,
  tokenPayload,
};
