const { Permission, User } = require('../models');
const { Op } = require('sequelize');
const {
  validatePermission,
  validatePermissionSearch,
  normalizePermissionCode,
} = require('../validations/permission.validation');
const { invalidateAllPermissionCache } = require('./authorization.service');

const creatorAttributes = ['id', 'username', 'email'];
const permissionAttributes = [
  'id',
  'module',
  'name',
  'permission_code',
  'description',
  'status',
  'is_system_permission',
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

function groupByModule(permissions) {
  return permissions.reduce((groups, permission) => {
    const moduleName = permission.module;
    if (!groups[moduleName]) {
      groups[moduleName] = [];
    }
    groups[moduleName].push(permission);
    return groups;
  }, {});
}

async function list({
  search,
  module,
  status,
  page = 1,
  limit = 10,
  includeDeleted = false,
  grouped = false,
  sortBy = 'module',
  sortOrder = 'ASC',
}) {
  const queryErrors = validatePermissionSearch({ status, page, limit });
  if (queryErrors.length > 0) {
    throw new Error(queryErrors.join(', '));
  }

  const allowedSortFields = ['module', 'name', 'permission_code', 'status', 'created_at', 'updated_at'];
  const normalizedSortBy = allowedSortFields.includes(sortBy) ? sortBy : 'module';
  const normalizedSortOrder = String(sortOrder).toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  const shouldGroup = grouped === 'true' || grouped === true;

  const where = {};

  if (search) {
    where[Op.or] = [
      { module: { [Op.iLike]: `%${search}%` } },
      { name: { [Op.iLike]: `%${search}%` } },
      { permission_code: { [Op.iLike]: `%${search}%` } },
      { description: { [Op.iLike]: `%${search}%` } },
    ];
  }

  if (module) {
    where.module = { [Op.iLike]: module.trim() };
  }

  if (status) {
    where.status = status;
  }

  const queryOptions = {
    where,
    attributes: permissionAttributes,
    include: includeAuditUsers(),
    order: [
      [normalizedSortBy, normalizedSortOrder],
      ['name', 'ASC'],
    ],
    paranoid: includeDeleted !== 'true' && includeDeleted !== true,
  };

  if (shouldGroup) {
    const rows = await Permission.findAll(queryOptions);
    return {
      total: rows.length,
      permissions: rows,
      groupedByModule: groupByModule(rows),
    };
  }

  const offset = (page - 1) * limit;
  const { count, rows } = await Permission.findAndCountAll({
    ...queryOptions,
    limit: parseInt(limit, 10),
    offset: parseInt(offset, 10),
  });

  return {
    total: count,
    page: parseInt(page, 10),
    limit: parseInt(limit, 10),
    permissions: rows,
  };
}

async function getById(id, { includeDeleted = false } = {}) {
  return Permission.findByPk(id, {
    attributes: permissionAttributes,
    include: includeAuditUsers(),
    paranoid: !includeDeleted,
  });
}

async function getByModule(moduleName, { status } = {}) {
  if (!moduleName || !String(moduleName).trim()) {
    throw new Error('Module name is required');
  }

  const where = {
    module: { [Op.iLike]: String(moduleName).trim() },
  };

  if (status) {
    if (!['Active', 'Inactive'].includes(status)) {
      throw new Error('Status filter must be Active or Inactive');
    }
    where.status = status;
  }

  const permissions = await Permission.findAll({
    where,
    attributes: permissionAttributes,
    order: [['name', 'ASC']],
  });

  return {
    module: permissions[0]?.module || String(moduleName).trim(),
    total: permissions.length,
    permissions,
  };
}

async function getAllGroupedByModule({ status } = {}) {
  const where = {};
  if (status) {
    if (!['Active', 'Inactive'].includes(status)) {
      throw new Error('Status filter must be Active or Inactive');
    }
    where.status = status;
  }

  const permissions = await Permission.findAll({
    where,
    attributes: permissionAttributes,
    order: [['module', 'ASC'], ['name', 'ASC']],
  });

  return {
    total: permissions.length,
    groupedByModule: groupByModule(permissions),
  };
}

async function assertUniquePermissionCode(code, excludeId = null) {
  const where = {
    permission_code: normalizePermissionCode(code),
  };

  if (excludeId) {
    where.id = { [Op.ne]: excludeId };
  }

  const existing = await Permission.findOne({ where });
  if (existing) {
    throw new Error('Permission code already exists');
  }
}

async function assertUniqueModuleName(moduleName, name, excludeId = null) {
  const where = {
    module: { [Op.iLike]: moduleName.trim() },
    name: { [Op.iLike]: name.trim() },
  };

  if (excludeId) {
    where.id = { [Op.ne]: excludeId };
  }

  const existing = await Permission.findOne({ where });
  if (existing) {
    throw new Error('Permission name already exists for this module');
  }
}

async function create(data, actorId) {
  const errors = validatePermission(data);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const moduleName = data.module.trim();
  const permissionName = data.name.trim();
  const permissionCode = normalizePermissionCode(data.permission_code);

  await assertUniquePermissionCode(permissionCode);
  await assertUniqueModuleName(moduleName, permissionName);

  const permission = await Permission.create({
    module: moduleName,
    name: permissionName,
    permission_code: permissionCode,
    description: data.description?.trim() || null,
    status: data.status || 'Active',
    is_system_permission: false,
    created_by: actorId || null,
    updated_by: actorId || null,
  });

  return getById(permission.id);
}

async function update(id, data, actorId) {
  const permission = await Permission.findByPk(id);
  if (!permission) {
    return null;
  }

  const errors = validatePermission(data, true);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const updates = { updated_by: actorId || null };
  const nextModule = data.module !== undefined ? data.module.trim() : permission.module;
  const nextName = data.name !== undefined ? data.name.trim() : permission.name;

  if (permission.is_system_permission && data.permission_code !== undefined) {
    const nextCode = normalizePermissionCode(data.permission_code);
    if (nextCode !== permission.permission_code) {
      throw new Error('System permission code cannot be changed');
    }
  }

  if (data.module !== undefined) {
    updates.module = nextModule;
  }

  if (data.name !== undefined) {
    updates.name = nextName;
  }

  if (data.permission_code !== undefined) {
    const permissionCode = normalizePermissionCode(data.permission_code);
    await assertUniquePermissionCode(permissionCode, id);
    updates.permission_code = permissionCode;
  }

  if (data.module !== undefined || data.name !== undefined) {
    await assertUniqueModuleName(nextModule, nextName, id);
  }

  if (data.description !== undefined) {
    updates.description = data.description?.trim() || null;
  }

  if (data.status !== undefined) {
    if (permission.is_system_permission && data.status === 'Inactive') {
      throw new Error('System permissions cannot be deactivated');
    }
    updates.status = data.status;
  }

  await permission.update(updates);
  invalidateAllPermissionCache();
  return getById(id);
}

async function softDelete(id, actorId) {
  const permission = await Permission.findByPk(id);
  if (!permission) {
    return null;
  }

  if (permission.is_system_permission) {
    throw new Error('System permissions cannot be deleted');
  }

  await permission.update({ updated_by: actorId || null });
  await permission.destroy();
  invalidateAllPermissionCache();
  return permission;
}

module.exports = {
  list,
  getById,
  getByModule,
  getAllGroupedByModule,
  create,
  update,
  softDelete,
};
