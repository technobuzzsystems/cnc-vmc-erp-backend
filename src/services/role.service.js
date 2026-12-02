const { Role, User } = require('../models');
const { Op } = require('sequelize');
const { validateRole, validateRoleSearch, SYSTEM_ROLE_NAMES } = require('../validations/role.validation');
const { generateRoleCode } = require('../utils/roleHelpers');

const creatorAttributes = ['id', 'username', 'email'];
const roleAttributes = [
  'id',
  'name',
  'role_code',
  'description',
  'status',
  'is_system_role',
  'created_by',
  'updated_by',
  'created_at',
  'updated_at',
  'deleted_at',
];

function includeAuditUsers() {
  return [
    { model: User, as: 'creator', attributes: creatorAttributes },
    { model: User, as: 'updater', attributes: creatorAttributes },
  ];
}

async function list({ search, status, page = 1, limit = 10, includeDeleted = false, sortBy = 'name', sortOrder = 'ASC' }) {
  const queryErrors = validateRoleSearch({ status, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const allowedSortFields = ['name', 'created_at', 'updated_at', 'role_code', 'status'];
  const normalizedSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'name';
  const normalizedSortOrder = String(sortOrder).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';

  const offset = (page - 1) * limit;
  const where = {};

  if (search) {
    where[Op.or] = [
      { name: { [Op.iLike]: `%${search}%` } },
      { role_code: { [Op.iLike]: `%${search}%` } },
      { description: { [Op.iLike]: `%${search}%` } },
    ];
  }

  if (status) {
    where.status = status;
  }

  const { count, rows } = await Role.findAndCountAll({
    where,
    attributes: roleAttributes,
    include: includeAuditUsers(),
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
    order: [[normalizedSortBy, normalizedSortOrder]],
    paranoid: includeDeleted !== 'true' && includeDeleted !== true,
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    roles: rows,
  };
}

async function getById(id, { includeDeleted = false } = {}) {
  return Role.findByPk(id, {
    attributes: roleAttributes,
    include: includeAuditUsers(),
    paranoid: !includeDeleted,
  });
}

async function assertUniqueName(name, excludeId = null) {
  const where = {
    name: { [Op.iLike]: name.trim() },
  };

  if (excludeId) {
    where.id = { [Op.ne]: excludeId };
  }

  const existing = await Role.findOne({ where });
  if (existing) {
    throw new Error('Role name already exists');
  }
}

async function create(data, actorId) {
  const errors = validateRole(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const trimmedName = data.name.trim();
  await assertUniqueName(trimmedName);

  const role_code = await generateRoleCode(Role, trimmedName);

  const role = await Role.create({
    name: trimmedName,
    role_code,
    description: data.description?.trim() || null,
    status: data.status || 'Active',
    is_system_role: false,
    created_by: actorId || null,
    updated_by: actorId || null,
  });

  return getById(role.id);
}

async function update(id, data, actorId) {
  const role = await Role.findByPk(id);
  if (!role) {
    return null;
  }

  const errors = validateRole(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  if (role.is_system_role && data.name && data.name.trim() !== role.name) {
    throw new Error('System role name cannot be changed');
  }

  const updates = { updated_by: actorId || null };

  if (data.name !== undefined) {
    const trimmedName = data.name.trim();
    await assertUniqueName(trimmedName, id);
    updates.name = trimmedName;
    updates.role_code = await generateRoleCode(Role, trimmedName, id);
  }

  if (data.description !== undefined) {
    updates.description = data.description?.trim() || null;
  }

  if (data.status !== undefined) {
    if (role.is_system_role && data.status === 'Inactive') {
      throw new Error('System roles cannot be deactivated');
    }
    updates.status = data.status;
  }

  await role.update(updates);
  return getById(id);
}

async function softDelete(id, actorId) {
  const role = await Role.findByPk(id);
  if (!role) {
    return null;
  }

  if (role.is_system_role || SYSTEM_ROLE_NAMES.includes(role.name)) {
    throw new Error('System roles cannot be deleted');
  }

  await role.update({ updated_by: actorId || null });
  await role.destroy();
  return role;
}

async function setStatus(id, status, actorId) {
  const role = await Role.findByPk(id);
  if (!role) {
    return null;
  }

  if (!['Active', 'Inactive'].includes(status)) {
    throw new Error('Status must be Active or Inactive');
  }

  if (role.is_system_role && status === 'Inactive') {
    throw new Error('System roles cannot be deactivated');
  }

  await role.update({
    status,
    updated_by: actorId || null,
  });

  return getById(id);
}

module.exports = {
  list,
  getById,
  create,
  update,
  softDelete,
  activate: (id, actorId) => setStatus(id, 'Active', actorId),
  deactivate: (id, actorId) => setStatus(id, 'Inactive', actorId),
};
