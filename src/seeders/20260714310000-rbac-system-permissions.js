'use strict';

const models = require('../models');
const {
  SYSTEM_PERMISSIONS,
  PO_MANAGER_PERMISSION_CODES,
  DESIGNER_PERMISSION_CODES,
  OPERATOR_PERMISSION_CODES,
  CUTTING_OPERATOR_PERMISSION_CODES,
  BENDING_OPERATOR_PERMISSION_CODES,
  CUTTING_QC_PERMISSION_CODES,
  BENDING_QC_PERMISSION_CODES,
  DISPATCH_SUPERVISOR_PERMISSION_CODES,
  SUPERVISOR_PERMISSION_CODES,
  ACCOUNTANT_PERMISSION_CODES,
} = require('../constants/systemPermissions');
const { invalidateAllPermissionCache } = require('../services/authorization.service');

const SEEDED_PERMISSION_CODES = new Set(
  SYSTEM_PERMISSIONS.map((permission) => permission.permission_code)
);

async function upsertSystemPermission(permissionData, transaction) {
  const payload = {
    module: permissionData.module,
    name: permissionData.name,
    permission_code: permissionData.permission_code,
    description: permissionData.description || null,
    status: 'Active',
    is_system_permission: true,
  };

  const matches = await models.Permission.findAll({
    where: { permission_code: permissionData.permission_code },
    paranoid: false,
    order: [['id', 'ASC']],
    transaction,
  });

  const activeMatch = matches.find((permission) => !permission.deleted_at);

  if (activeMatch) {
    await activeMatch.update(payload, { transaction });

    const duplicateIds = matches
      .filter((permission) => permission.id !== activeMatch.id && !permission.deleted_at)
      .map((permission) => permission.id);

    if (duplicateIds.length > 0) {
      await models.Permission.destroy({
        where: { id: duplicateIds },
        transaction,
      });
    }

    return activeMatch;
  }

  const softDeletedMatch = matches.find((permission) => permission.deleted_at);
  if (softDeletedMatch) {
    await softDeletedMatch.restore({ transaction });
    await softDeletedMatch.update(payload, { transaction });
    return softDeletedMatch;
  }

  return models.Permission.create(payload, { transaction });
}

async function retireRemovedSystemPermissions(transaction) {
  const existingSystemPermissions = await models.Permission.findAll({
    where: { is_system_permission: true },
    paranoid: false,
    transaction,
  });

  const retired = existingSystemPermissions.filter(
    (permission) => !SEEDED_PERMISSION_CODES.has(permission.permission_code)
  );

  if (retired.length === 0) {
    return;
  }

  const retiredIds = retired.map((permission) => permission.id);

  await queryInterfaceSafeBulkDeleteRolePermissions(retiredIds, transaction);

  for (const permission of retired) {
    if (!permission.deleted_at) {
      await permission.destroy({ transaction });
    }
  }

  console.log(`Retired ${retired.length} system permissions no longer in seed catalog.`);
}

async function queryInterfaceSafeBulkDeleteRolePermissions(permissionIds, transaction) {
  await models.RolePermission.destroy({
    where: { permission_id: permissionIds },
    transaction,
  });
}

async function assignPermissionsToRole(role, permissionIds, transaction) {
  await role.setPermissions(permissionIds, { transaction });
}

async function ensureRole(roleData, transaction) {
  let role = await models.Role.findOne({
    where: { role_code: roleData.role_code },
    transaction,
  });

  if (!role) {
    role = await models.Role.findOne({
      where: { name: roleData.name },
      transaction,
    });
  }

  if (!role) {
    role = await models.Role.create(roleData, { transaction });
    console.log(`Created ${roleData.name} role.`);
  }

  return role;
}

async function seedRolePermissions(roleData, permissionCodes, permissionRecords, transaction) {
  const role = await ensureRole(roleData, transaction);
  const permissions = permissionRecords.filter((permission) =>
    permissionCodes.includes(permission.permission_code)
  );

  await assignPermissionsToRole(
    role,
    permissions.map((permission) => permission.id),
    transaction
  );
  console.log(`Assigned ${permissions.length} permissions to ${roleData.name} role.`);
}

/** @type {import('sequelize-cli').Seeder} */
module.exports = {
  async up(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const permissionRecords = [];

      for (const permissionData of SYSTEM_PERMISSIONS) {
        const permission = await upsertSystemPermission(permissionData, transaction);
        permissionRecords.push(permission);
      }

      await retireRemovedSystemPermissions(transaction);

      let adminRole = await models.Role.findOne({
        where: { name: 'Admin' },
        transaction,
      });

      if (!adminRole) {
        adminRole = await models.Role.create({
          name: 'Admin',
          role_code: 'ADMIN',
          description: 'System administrator',
          status: 'Active',
          is_system_role: true,
        }, { transaction });
        console.log('Created Admin role during permission seed.');
      }

      await assignPermissionsToRole(
        adminRole,
        permissionRecords.map((permission) => permission.id),
        transaction
      );
      console.log(`Assigned ${permissionRecords.length} permissions to Admin role.`);

      let poManagerRole = await models.Role.findOne({
        where: { name: 'PO Manager' },
        transaction,
      });

      if (!poManagerRole) {
        poManagerRole = await models.Role.create({
          name: 'PO Manager',
          role_code: 'PO_MANAGER',
          description: 'Procurement and purchase order management',
          status: 'Active',
          is_system_role: false,
        }, { transaction });
        console.log('Created PO Manager role.');
      }

      const poManagerPermissions = permissionRecords.filter((permission) =>
        PO_MANAGER_PERMISSION_CODES.includes(permission.permission_code)
      );

      await assignPermissionsToRole(
        poManagerRole,
        poManagerPermissions.map((permission) => permission.id),
        transaction
      );
      console.log(`Assigned ${poManagerPermissions.length} permissions to PO Manager role.`);

      await seedRolePermissions({
        name: 'Designer',
        role_code: 'DESIGNER',
        description: 'Design and assign job cards to operators',
        status: 'Active',
        is_system_role: false,
      }, DESIGNER_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Operator',
        role_code: 'OPERATOR',
        description: 'Shopfloor operator — sees only assigned job cards',
        status: 'Active',
        is_system_role: false,
      }, OPERATOR_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Cutting Operator',
        role_code: 'CUTTING_OPERATOR',
        description: 'Cutting shopfloor operator — sees only assigned cutting jobs',
        status: 'Active',
        is_system_role: false,
      }, CUTTING_OPERATOR_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Bending Operator',
        role_code: 'BENDING_OPERATOR',
        description: 'Bending shopfloor operator — sees only assigned bending jobs',
        status: 'Active',
        is_system_role: false,
      }, BENDING_OPERATOR_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Cutting QC Inspector',
        role_code: 'CUTTING_QC_INSPECTOR',
        description: 'Inspects all jobs in the cutting QC stage',
        status: 'Active',
        is_system_role: false,
      }, CUTTING_QC_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Bending QC Inspector',
        role_code: 'BENDING_QC_INSPECTOR',
        description: 'Inspects all jobs in the bending QC stage',
        status: 'Active',
        is_system_role: false,
      }, BENDING_QC_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Dispatch Supervisor',
        role_code: 'DISPATCH_SUPERVISOR',
        description: 'Dispatches jobs assigned to them — cannot see other dispatch users’ jobs',
        status: 'Active',
        is_system_role: false,
      }, DISPATCH_SUPERVISOR_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Accountant',
        role_code: 'ACCOUNTANT',
        description: 'Creates invoices for jobs after QC and sends them to dispatch',
        status: 'Active',
        is_system_role: false,
      }, ACCOUNTANT_PERMISSION_CODES, permissionRecords, transaction);

      await seedRolePermissions({
        name: 'Supervisor',
        role_code: 'SUPERVISOR',
        description: 'Supervises production workflow across stages',
        status: 'Active',
        is_system_role: false,
      }, SUPERVISOR_PERMISSION_CODES, permissionRecords, transaction);

      await transaction.commit();
      invalidateAllPermissionCache();
      console.log(`Seeded ${permissionRecords.length} system permissions.`);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down(queryInterface) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      const systemPermissions = await models.Permission.findAll({
        where: { is_system_permission: true },
        attributes: ['id'],
        transaction,
      });

      const permissionIds = systemPermissions.map((permission) => permission.id);

      if (permissionIds.length > 0) {
        await queryInterface.bulkDelete('role_permissions', {
          permission_id: permissionIds,
        }, { transaction });
      }

      await models.Permission.destroy({
        where: { is_system_permission: true },
        force: true,
        transaction,
      });

      const adminRole = await models.Role.findOne({
        where: { name: 'Admin' },
        transaction,
      });

      await models.Role.destroy({
        where: { name: ['PO Manager', 'Designer', 'Operator'] },
        force: true,
        transaction,
      });

      if (adminRole) {
        await adminRole.setPermissions([], { transaction });
      }

      await transaction.commit();
      invalidateAllPermissionCache();
      console.log('Removed seeded system permissions and PO Manager role assignments.');
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
};
