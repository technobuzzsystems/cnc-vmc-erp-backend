const bcrypt = require('bcryptjs');
const { User, Role } = require('../models');
const { Op } = require('sequelize');
const {
  validateUser,
  validateUserSearch,
  validateAdminResetPassword,
} = require('../validations/user.validation');
const {
  generateUserCode,
  formatUserListResponse,
  formatUserResponse,
} = require('../utils/userHelpers');

const BCRYPT_ROUNDS = 10;
const PROTECTED_USERNAMES = ['admin'];

const auditUserAttributes = ['id', 'username', 'email', 'full_name'];
const roleAttributes = ['id', 'name', 'role_code', 'status'];
const userAttributes = [
  'id',
  'user_code',
  'full_name',
  'username',
  'email',
  'role',
  'role_id',
  'status',
  'created_by',
  'updated_by',
  'created_at',
  'updated_at',
  'deleted_at',
];

function includeRelations() {
  return [
    { model: Role, as: 'roleRecord', attributes: roleAttributes },
    { model: User, as: 'creator', attributes: auditUserAttributes },
    { model: User, as: 'updater', attributes: auditUserAttributes },
  ];
}

async function list({
  search,
  status,
  role_id,
  role_code,
  page = 1,
  limit = 10,
  includeDeleted = false,
  sortBy = 'full_name',
  sortOrder = 'ASC',
}) {
  const queryErrors = validateUserSearch({ status, role_id, role_code, page, limit, sortBy, sortOrder });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const allowedSortFields = ['full_name', 'username', 'email', 'status', 'created_at', 'updated_at'];
  const normalizedSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'full_name';
  const normalizedSortOrder = String(sortOrder).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  const offset = (parseInt(page, 10) - 1) * parseInt(limit, 10);
  const where = {};

  if (search) {
    const term = `%${search.trim()}%`;
    where[Op.or] = [
      { full_name: { [Op.iLike]: term } },
      { username: { [Op.iLike]: term } },
      { email: { [Op.iLike]: term } },
      { user_code: { [Op.iLike]: term } },
    ];
  }

  if (status) {
    where.status = status;
  }

  if (role_id) {
    where.role_id = parseInt(role_id, 10);
  }

  const includes = includeRelations();
  if (role_code) {
    const roleInclude = includes.find((item) => item.as === 'roleRecord');
    if (roleInclude) {
      roleInclude.where = {
        role_code: String(role_code).trim().toUpperCase(),
      };
      roleInclude.required = true;
    }
  }

  const { count, rows } = await User.findAndCountAll({
    where,
    attributes: userAttributes,
    include: includes,
    limit: parseInt(limit, 10),
    offset,
    order: [[normalizedSortBy, normalizedSortOrder]],
    paranoid: includeDeleted !== 'true' && includeDeleted !== true,
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    users: rows.map(formatUserListResponse),
  };
}

async function getById(id, { includeDeleted = false } = {}) {
  const user = await User.findByPk(id, {
    attributes: userAttributes,
    include: includeRelations(),
    paranoid: !includeDeleted,
  });

  return user ? formatUserResponse(user) : null;
}

async function getActiveRoles() {
  const roles = await Role.findAll({
    where: { status: 'Active' },
    attributes: roleAttributes,
    order: [['name', 'ASC']],
  });

  return roles;
}

async function assertUniqueUsername(username, excludeId = null) {
  const where = {
    username: { [Op.iLike]: username.trim() },
  };

  if (excludeId) {
    where.id = { [Op.ne]: excludeId };
  }

  const existing = await User.findOne({ where });
  if (existing) {
    throw new Error('Username already exists');
  }
}

async function assertUniqueEmail(email, excludeId = null) {
  const normalizedEmail = email.trim().toLowerCase();
  const where = {
    email: { [Op.iLike]: normalizedEmail },
  };

  if (excludeId) {
    where.id = { [Op.ne]: excludeId };
  }

  const existing = await User.findOne({ where });
  if (existing) {
    throw new Error('Email already exists');
  }
}

async function resolveActiveRole(roleId) {
  const role = await Role.findOne({
    where: {
      id: roleId,
      status: 'Active',
    },
  });

  if (!role) {
    throw new Error('Selected role does not exist or is inactive');
  }

  return role;
}

async function create(data, actorId) {
  const errors = validateUser(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const trimmedUsername = data.username.trim();
  const trimmedEmail = data.email.trim().toLowerCase();
  const trimmedFullName = data.full_name.trim();

  await assertUniqueUsername(trimmedUsername);
  await assertUniqueEmail(trimmedEmail);

  const roleRecord = await resolveActiveRole(parseInt(data.role_id, 10));
  const password_hash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
  const user_code = await generateUserCode(User);

  const user = await User.create({
    user_code,
    full_name: trimmedFullName,
    username: trimmedUsername,
    email: trimmedEmail,
    password_hash,
    role: roleRecord.name,
    role_id: roleRecord.id,
    status: data.status || 'Active',
    created_by: actorId || null,
    updated_by: actorId || null,
  });

  return getById(user.id);
}

async function update(id, data, actorId) {
  const user = await User.findByPk(id);
  if (!user) {
    return null;
  }

  const errors = validateUser(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = { updated_by: actorId || null };

  if (data.full_name !== undefined) {
    updates.full_name = data.full_name.trim();
  }

  if (data.username !== undefined) {
    const trimmedUsername = data.username.trim();
    await assertUniqueUsername(trimmedUsername, id);
    updates.username = trimmedUsername;
  }

  if (data.email !== undefined) {
    const trimmedEmail = data.email.trim().toLowerCase();
    await assertUniqueEmail(trimmedEmail, id);
    updates.email = trimmedEmail;
  }

  if (data.role_id !== undefined) {
    const roleRecord = await resolveActiveRole(parseInt(data.role_id, 10));
    updates.role_id = roleRecord.id;
    updates.role = roleRecord.name;
  }

  if (data.status !== undefined) {
    if (PROTECTED_USERNAMES.includes(user.username) && data.status === 'Inactive') {
      throw new Error('Default administrator account cannot be deactivated');
    }
    updates.status = data.status;
  }

  if (data.password) {
    updates.password_hash = await bcrypt.hash(data.password, BCRYPT_ROUNDS);
    updates.refresh_token = null;
    updates.reset_password_token = null;
    updates.reset_password_expires = null;
    updates.failed_login_attempts = 0;
    updates.account_locked_until = null;
  }

  await user.update(updates);
  return getById(id);
}

async function softDelete(id, actorId) {
  const user = await User.findByPk(id);
  if (!user) {
    return null;
  }

  if (PROTECTED_USERNAMES.includes(user.username)) {
    throw new Error('Default administrator account cannot be deleted');
  }

  if (actorId && actorId === user.id) {
    throw new Error('You cannot delete your own account');
  }

  await user.update({ status: 'Inactive', updated_by: actorId || null });
  await user.destroy();
  return formatUserResponse(user);
}

async function setStatus(id, status, actorId) {
  const user = await User.findByPk(id);
  if (!user) {
    return null;
  }

  if (!['Active', 'Inactive'].includes(status)) {
    throw new Error('Status must be Active or Inactive');
  }

  if (PROTECTED_USERNAMES.includes(user.username) && status === 'Inactive') {
    throw new Error('Default administrator account cannot be deactivated');
  }

  await user.update({
    status,
    updated_by: actorId || null,
    ...(status === 'Inactive' ? { refresh_token: null } : {}),
  });

  return getById(id);
}

async function resetPassword(id, data, actorId) {
  const user = await User.findByPk(id);
  if (!user) {
    return null;
  }

  const errors = validateAdminResetPassword(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const newPassword = data.new_password || data.password;
  const password_hash = await bcrypt.hash(newPassword, BCRYPT_ROUNDS);

  await user.update({
    password_hash,
    refresh_token: null,
    reset_password_token: null,
    reset_password_expires: null,
    failed_login_attempts: 0,
    account_locked_until: null,
    updated_by: actorId || null,
  });

  return getById(id);
}

module.exports = {
  list,
  getById,
  getActiveRoles,
  create,
  update,
  softDelete,
  activate: (id, actorId) => setStatus(id, 'Active', actorId),
  deactivate: (id, actorId) => setStatus(id, 'Inactive', actorId),
  resetPassword,
};
