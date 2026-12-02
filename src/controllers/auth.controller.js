const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { Op } = require('sequelize');
const { User, Role, LoginHistory } = require('../models');
const { formatUserResponse } = require('../utils/userHelpers');
const {
  buildAuthTokens,
  tokenPayload,
  setRefreshCookie,
  clearRefreshCookie,
  resolveRefreshToken,
  verifyRefreshToken,
  signAccessToken,
} = require('../utils/authTokens');
const userService = require('../services/user.service');
const authorizationService = require('../services/authorization.service');
require('../config/loadEnv');

const roleInclude = {
  model: Role,
  as: 'roleRecord',
  attributes: ['id', 'name', 'role_code'],
};

function getUserRoleName(user) {
  return user.roleRecord?.name || user.role;
}

exports.register = async (req, res) => {
  try {
    const payload = {
      full_name: req.body.full_name || req.body.username,
      username: req.body.username,
      email: req.body.email,
      password: req.body.password,
      role_id: req.body.role_id,
      status: req.body.status || 'Active',
    };

    const user = await userService.create(payload, req.user?.id);

    res.status(201).json({
      message: 'User registered successfully',
      user,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { username, password } = req.body;
    const ip_address = req.ip;
    const user_agent = req.headers['user-agent'] || '';

    const user = await User.findOne({
      where: { username },
      include: [roleInclude],
    });

    if (!user) {
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    if (user.account_locked_until && user.account_locked_until > new Date()) {
      return res.status(403).json({ error: 'Account is temporarily locked. Try again later.' });
    }

    const isValid = await bcrypt.compare(password, user.password_hash);
    if (!isValid) {
      user.failed_login_attempts += 1;
      if (user.failed_login_attempts >= 5) {
        user.account_locked_until = new Date(Date.now() + 15 * 60 * 1000);
      }
      await user.save();

      await LoginHistory.create({ user_id: user.id, ip_address, user_agent, status: 'Failed' });
      return res.status(401).json({ error: 'Invalid username or password' });
    }

    user.failed_login_attempts = 0;
    user.account_locked_until = null;

    const roleName = getUserRoleName(user);
    const { token, refreshToken } = buildAuthTokens(user, roleName);

    user.refresh_token = refreshToken;
    await user.save();

    await LoginHistory.create({ user_id: user.id, ip_address, user_agent, status: 'Success' });

    setRefreshCookie(res, refreshToken);

    res.json({
      ...tokenPayload(token, refreshToken),
      user: formatUserResponse(user),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.refreshToken = async (req, res) => {
  const refreshToken = resolveRefreshToken(req);
  if (!refreshToken) {
    return res.status(401).json({ error: 'Refresh token required' });
  }

  try {
    const payload = verifyRefreshToken(refreshToken);
    if (payload.typ && payload.typ !== 'refresh') {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    const user = await User.findByPk(payload.id, {
      include: [roleInclude],
    });

    if (!user || user.refresh_token !== refreshToken) {
      return res.status(401).json({ error: 'Invalid refresh token' });
    }

    if (user.status && user.status !== 'Active') {
      return res.status(403).json({ error: 'User account is inactive' });
    }

    const roleName = getUserRoleName(user);
    const token = signAccessToken(user, roleName);
    setRefreshCookie(res, refreshToken);

    res.json(tokenPayload(token, refreshToken));
  } catch (error) {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }
};

exports.logout = async (req, res) => {
  const refreshToken = resolveRefreshToken(req);
  if (refreshToken) {
    const user = await User.findOne({ where: { refresh_token: refreshToken } });
    if (user) {
      user.refresh_token = null;
      await user.save();
    }
  }
  clearRefreshCookie(res);
  res.json({ message: 'Logged out successfully' });
};

exports.getProfile = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ['id', 'user_code', 'full_name', 'username', 'email', 'role', 'role_id', 'status', 'created_at', 'updated_at'],
      include: [roleInclude],
    });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json(formatUserResponse(user));
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const { full_name, email } = req.body;
    const user = await userService.update(req.user.id, { full_name, email }, req.user.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }
    res.json({
      message: 'Profile updated successfully',
      user,
    });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

exports.getMyPermissions = async (req, res) => {
  try {
    const user = await User.findByPk(req.user.id, {
      attributes: ['id', 'role', 'role_id', 'status'],
      include: [{
        model: Role,
        as: 'roleRecord',
        attributes: ['id', 'name', 'role_code', 'status'],
      }],
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (user.status !== 'Active') {
      return res.status(403).json({ error: 'User account is inactive' });
    }

    const permissions = await authorizationService.getUserPermissions({
      role_id: user.role_id,
      role: getUserRoleName(user),
    });

    res.json(permissions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.forgotPassword = async (req, res) => {
  const { email } = req.body;
  try {
    if (!email) {
      return res.status(400).json({ error: 'Username or email is required' });
    }

    const identifier = String(email).trim();
    const user = await User.findOne({
      where: {
        [Op.or]: [
          { email: identifier },
          { username: identifier },
        ],
      },
    });

    if (!user) {
      return res.json({ message: 'If an account with that username or email exists, a password reset link has been sent.' });
    }

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.reset_password_token = resetToken;
    user.reset_password_expires = new Date(Date.now() + 15 * 60 * 1000); // valid 15 minutes
    await user.save();

    console.log(`[AUTH] Password reset token generated for user ${user.username} (${user.email}): ${resetToken}`);

    // If email service / SMTP is configured, attempt sending email
    try {
      const emailConfig = require('../config/email.config');
      if (emailConfig.isConfigured() && user.email) {
        const emailService = require('../services/email.service');
        const resetUrl = `${process.env.APP_URL || 'http://localhost:4200'}/#/reset-password?token=${resetToken}`;
        await emailService.sendEmail({
          to: user.email,
          subject: 'Laser ERP - Password Reset Request',
          emailType: 'Other',
          html: `
            <div style="font-family: Arial, sans-serif; padding: 20px; color: #333; line-height: 1.6;">
              <h2 style="color: #10B981;">Password Reset Request</h2>
              <p>Hello <strong>${user.full_name || user.username}</strong>,</p>
              <p>We received a request to reset your password for your <strong>Laser ERP</strong> account.</p>
              <p>Click the button below to reset your password (valid for 15 minutes):</p>
              <p style="margin: 25px 0;">
                <a href="${resetUrl}" style="background-color: #10B981; color: #ffffff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: bold; display: inline-block;">
                  Reset My Password
                </a>
              </p>
              <p style="color: #666; font-size: 13px;">Or copy and paste this link in your browser:<br/><a href="${resetUrl}" style="color: #10B981;">${resetUrl}</a></p>
              <hr style="border: none; border-top: 1px solid #eee; margin: 20px 0;" />
              <p style="color: #999; font-size: 12px;">If you did not request a password reset, you can safely ignore this email.</p>
            </div>
          `,
        });
      }
    } catch (mailErr) {
      console.error('[AUTH] Failed to send password reset email:', mailErr.message);
    }

    res.json({ message: 'If an account with that username or email exists, a password reset link has been sent.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.resetPassword = async (req, res) => {
  const { token, newPassword } = req.body;
  try {
    const user = await User.findOne({
      where: {
        reset_password_token: token,
      },
    });

    if (!user || user.reset_password_expires < new Date()) {
      return res.status(400).json({ error: 'Password reset token is invalid or has expired.' });
    }

    user.password_hash = await bcrypt.hash(newPassword, 10);
    user.reset_password_token = null;
    user.reset_password_expires = null;
    user.account_locked_until = null;
    user.failed_login_attempts = 0;

    await user.save();
    res.json({ message: 'Password has been reset successfully.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.changePassword = async (req, res) => {
  const { oldPassword, newPassword } = req.body;
  try {
    const user = await User.findByPk(req.user.id);
    if (!user) return res.status(404).json({ error: 'User not found' });

    const isValid = await bcrypt.compare(oldPassword, user.password_hash);
    if (!isValid) {
      return res.status(400).json({ error: 'Incorrect old password.' });
    }

    user.password_hash = await bcrypt.hash(newPassword, 10);
    await user.save();
    res.json({ message: 'Password changed successfully.' });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
