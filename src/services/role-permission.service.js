const { sequelize, Role, Permission } = require('../models');
const { Op } = require('sequelize');
const {
  validateRoleId,
  validatePermissionId,
  validatePermissionIds,
  parseUniquePermissionIds,
} = require('../validations/role-permission.validation');
const { recordAuditLog } = require('../utils/auditLogHelpers');
const { invalidateRolePermissionCache } = require('./authorization.service');

const permissionAttributes = [
  'id',
  'module',
  'name',
  'permission_code',
  'description',
  'status',
];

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

async function getRoleOrThrow(roleId) {
  const role = await Role.findByPk(roleId, {
    attributes: ['id', 'name', 'role_code', 'status'],
  });
  if (!role) {
    throw new Error('Role not found');
  }
  return role;
}

async function getCurrentRolePermissionSnapshot(roleId, transaction) {
  const permissions = await Permission.findAll({
    attributes: permissionAttributes,
    include: [{
      model: Role,
      as: 'roles',
      where: { id: roleId },
      attributes: [],
      through: { attributes: [] },
    }],
    order: [['module', 'ASC'], ['name', 'ASC']],
    transaction,
  });

  return {
    permission_ids: permissions.map((permission) => permission.id),
    permission_codes: permissions.map((permission) => permission.permission_code),
    permissions,
    groupedByModule: groupByModule(permissions),
  };
}

async function resolveActivePermissionIds(permissionIds, transaction) {
  const uniqueIds = parseUniquePermissionIds(permissionIds);
  if (uniqueIds.length === 0) {
    return [];
  }

  const permissions = await Permission.findAll({
    where: {
      id: { [Op.in]: uniqueIds },
      status: 'Active',
    },
    attributes: ['id', 'permission_code'],
    transaction,
  });

  if (permissions.length !== uniqueIds.length) {
    throw new Error('One or more permission IDs are invalid or inactive');
  }

  return uniqueIds;
}

function buildRolePermissionResponse(role, snapshot) {
  return {
    role_id: role.id,
    role_name: role.name,
    role_code: role.role_code,
    permission_ids: snapshot.permission_ids,
    permissions: snapshot.permissions,
    groupedByModule: snapshot.groupedByModule,
  };
}

async function getRolePermissions(roleId) {
  const errors = validateRoleId(roleId);
  if (errors.length > 0) {
    throw new Error(errors.join(', '));
  }

  const role = await getRoleOrThrow(parseInt(roleId, 10));
  const snapshot = await getCurrentRolePermissionSnapshot(role.id);
  return buildRolePermissionResponse(role, snapshot);
}

async function replaceRolePermissions(roleId, permissionIds, actorId, ipAddress) {
  const parsedRoleId = parseInt(roleId, 10);
  const roleErrors = validateRoleId(roleId);
  if (roleErrors.length > 0) {
    throw new Error(roleErrors.join(', '));
  }

  const idErrors = validatePermissionIds(permissionIds, { allowEmpty: true });
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const role = await getRoleOrThrow(parsedRoleId);
  const transaction = await sequelize.transaction();

  try {
    const oldSnapshot = await getCurrentRolePermissionSnapshot(parsedRoleId, transaction);
    const nextPermissionIds = await resolveActivePermissionIds(permissionIds, transaction);

    await role.setPermissions(nextPermissionIds, { transaction });

    const newSnapshot = await getCurrentRolePermissionSnapshot(parsedRoleId, transaction);

    await recordAuditLog({
      userId: actorId,
      action: 'ROLE_PERMISSIONS_REPLACED',
      entityName: 'Role',
      entityId: parsedRoleId,
      oldValues: {
        role_id: parsedRoleId,
        role_name: role.name,
        permission_ids: oldSnapshot.permission_ids,
        permission_codes: oldSnapshot.permission_codes,
      },
      newValues: {
        role_id: parsedRoleId,
        role_name: role.name,
        permission_ids: newSnapshot.permission_ids,
        permission_codes: newSnapshot.permission_codes,
      },
      ipAddress,
      transaction,
    });

    await transaction.commit();
    invalidateRolePermissionCache(parsedRoleId);
    return buildRolePermissionResponse(role, newSnapshot);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function addRolePermissions(roleId, permissionIds, actorId, ipAddress) {
  const parsedRoleId = parseInt(roleId, 10);
  const roleErrors = validateRoleId(roleId);
  if (roleErrors.length > 0) {
    throw new Error(roleErrors.join(', '));
  }

  const idErrors = validatePermissionIds(permissionIds);
  if (idErrors.length > 0) {
    throw new Error(idErrors.join(', '));
  }

  const role = await getRoleOrThrow(parsedRoleId);
  const transaction = await sequelize.transaction();

  try {
    const oldSnapshot = await getCurrentRolePermissionSnapshot(parsedRoleId, transaction);
    const incomingIds = await resolveActivePermissionIds(permissionIds, transaction);
    const mergedIds = [...new Set([...oldSnapshot.permission_ids, ...incomingIds])];

    await role.setPermissions(mergedIds, { transaction });

    const newSnapshot = await getCurrentRolePermissionSnapshot(parsedRoleId, transaction);

    await recordAuditLog({
      userId: actorId,
      action: 'ROLE_PERMISSIONS_ADDED',
      entityName: 'Role',
      entityId: parsedRoleId,
      oldValues: {
        role_id: parsedRoleId,
        role_name: role.name,
        permission_ids: oldSnapshot.permission_ids,
        permission_codes: oldSnapshot.permission_codes,
      },
      newValues: {
        role_id: parsedRoleId,
        role_name: role.name,
        added_permission_ids: incomingIds,
        permission_ids: newSnapshot.permission_ids,
        permission_codes: newSnapshot.permission_codes,
      },
      ipAddress,
      transaction,
    });

    await transaction.commit();
    invalidateRolePermissionCache(parsedRoleId);
    return buildRolePermissionResponse(role, newSnapshot);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

async function removeRolePermission(roleId, permissionId, actorId, ipAddress) {
  const parsedRoleId = parseInt(roleId, 10);
  const parsedPermissionId = parseInt(permissionId, 10);

  const roleErrors = validateRoleId(roleId);
  if (roleErrors.length > 0) {
    throw new Error(roleErrors.join(', '));
  }

  const permissionErrors = validatePermissionId(permissionId);
  if (permissionErrors.length > 0) {
    throw new Error(permissionErrors.join(', '));
  }

  const role = await getRoleOrThrow(parsedRoleId);
  const permission = await Permission.findByPk(parsedPermissionId, {
    attributes: permissionAttributes,
  });

  if (!permission) {
    throw new Error('Permission not found');
  }

  const transaction = await sequelize.transaction();

  try {
    const oldSnapshot = await getCurrentRolePermissionSnapshot(parsedRoleId, transaction);

    if (!oldSnapshot.permission_ids.includes(parsedPermissionId)) {
      throw new Error('Permission is not assigned to this role');
    }

    await role.removePermission(parsedPermissionId, { transaction });

    const newSnapshot = await getCurrentRolePermissionSnapshot(parsedRoleId, transaction);

    await recordAuditLog({
      userId: actorId,
      action: 'ROLE_PERMISSION_REMOVED',
      entityName: 'Role',
      entityId: parsedRoleId,
      oldValues: {
        role_id: parsedRoleId,
        role_name: role.name,
        permission_ids: oldSnapshot.permission_ids,
        permission_codes: oldSnapshot.permission_codes,
      },
      newValues: {
        role_id: parsedRoleId,
        role_name: role.name,
        removed_permission_id: parsedPermissionId,
        removed_permission_code: permission.permission_code,
        permission_ids: newSnapshot.permission_ids,
        permission_codes: newSnapshot.permission_codes,
      },
      ipAddress,
      transaction,
    });

    await transaction.commit();
    invalidateRolePermissionCache(parsedRoleId);
    return buildRolePermissionResponse(role, newSnapshot);
  } catch (error) {
    await transaction.rollback();
    throw error;
  }
}

module.exports = {
  getRolePermissions,
  replaceRolePermissions,
  addRolePermissions,
  removeRolePermission,
};
