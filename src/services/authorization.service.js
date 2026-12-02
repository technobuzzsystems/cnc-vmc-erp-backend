const { Role, Permission } = require('../models');
const { Op } = require('sequelize');

const CACHE_TTL_MS = parseInt(process.env.PERMISSION_CACHE_TTL_MS || '600000', 10);
const cache = new Map();

function getCachedEntry(roleId) {
  const entry = cache.get(roleId);
  if (!entry) {
    return null;
  }

  if (Date.now() > entry.expiresAt) {
    cache.delete(roleId);
    return null;
  }

  return entry;
}

async function fetchRolePermissionCodes(roleId) {
  const role = await Role.findByPk(roleId, {
    attributes: ['id', 'status'],
  });

  if (!role || role.status !== 'Active') {
    return new Set();
  }

  const permissions = await Permission.findAll({
    attributes: ['permission_code'],
    where: { status: 'Active' },
    include: [{
      model: Role,
      as: 'roles',
      where: { id: roleId },
      attributes: [],
      through: { attributes: [] },
    }],
  });

  return new Set(permissions.map((permission) => permission.permission_code.toLowerCase()));
}

async function getRolePermissionCodes(roleId) {
  const parsedRoleId = parseInt(roleId, 10);
  if (!Number.isInteger(parsedRoleId) || parsedRoleId <= 0) {
    return new Set();
  }

  const cached = getCachedEntry(parsedRoleId);
  if (cached) {
    return cached.codes;
  }

  const codes = await fetchRolePermissionCodes(parsedRoleId);
  cache.set(parsedRoleId, {
    codes,
    expiresAt: Date.now() + CACHE_TTL_MS,
  });

  return codes;
}

async function getUserPermissions(user) {
  if (!user?.role_id) {
    return {
      role_id: null,
      role_name: user?.role || null,
      permissions: [],
    };
  }

  const role = await Role.findByPk(user.role_id, {
    attributes: ['id', 'name', 'role_code', 'status'],
  });

  if (!role) {
    return {
      role_id: user.role_id,
      role_name: user.role || null,
      permissions: [],
    };
  }

  const codes = await getRolePermissionCodes(role.id);

  return {
    role_id: role.id,
    role_name: role.name,
    role_code: role.role_code,
    role_status: role.status,
    permissions: [...codes].sort(),
  };
}

function roleHasPermission(roleId, permissionCode) {
  return getRolePermissionCodes(roleId).then((codes) => {
    if (!permissionCode) {
      return false;
    }
    return codes.has(String(permissionCode).trim().toLowerCase());
  });
}

function invalidateRolePermissionCache(roleId) {
  if (roleId === undefined || roleId === null) {
    return;
  }
  cache.delete(parseInt(roleId, 10));
}

function invalidateAllPermissionCache() {
  cache.clear();
}

module.exports = {
  getRolePermissionCodes,
  getUserPermissions,
  roleHasPermission,
  invalidateRolePermissionCache,
  invalidateAllPermissionCache,
};
