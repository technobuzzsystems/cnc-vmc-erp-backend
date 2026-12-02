'use strict';

const ASSIGN_PERMISSION = {
  module: 'Production Workflow',
  name: 'Dispatch Assign',
  permission_code: 'production.dispatch.assign',
  description: 'After invoicing, assign jobs to a dispatch user',
};

async function getPermissionId(queryInterface, Sequelize, code) {
  const [row] = await queryInterface.sequelize.query(
    `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
    {
      replacements: { code },
      type: Sequelize.QueryTypes.SELECT,
    }
  );
  return row?.id || null;
}

async function getRoleId(queryInterface, Sequelize, { name, roleCode }) {
  const [row] = await queryInterface.sequelize.query(
    `SELECT id FROM roles WHERE role_code = :roleCode OR name = :name LIMIT 1`,
    {
      replacements: { roleCode, name },
      type: Sequelize.QueryTypes.SELECT,
    }
  );
  return row?.id || null;
}

async function grantPermission(queryInterface, Sequelize, roleId, permissionId, now) {
  if (!roleId || !permissionId) return;
  const [link] = await queryInterface.sequelize.query(
    `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permissionId LIMIT 1`,
    {
      replacements: { roleId, permissionId },
      type: Sequelize.QueryTypes.SELECT,
    }
  );
  if (link?.id) return;
  await queryInterface.bulkInsert('role_permissions', [{
    role_id: roleId,
    permission_id: permissionId,
    created_at: now,
    updated_at: now,
  }]);
}

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    const table = await queryInterface.describeTable('job_cards');
    if (!table.dispatch_user_id) {
      await queryInterface.addColumn('job_cards', 'dispatch_user_id', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }
    if (!table.dispatch_user) {
      await queryInterface.addColumn('job_cards', 'dispatch_user', {
        type: Sequelize.STRING,
        allowNull: true,
      });
    }
    if (!table.dispatch_assigned_at) {
      await queryInterface.addColumn('job_cards', 'dispatch_assigned_at', {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }
    if (!table.dispatch_assigned_by) {
      await queryInterface.addColumn('job_cards', 'dispatch_assigned_by', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }

    let permissionId = await getPermissionId(queryInterface, Sequelize, ASSIGN_PERMISSION.permission_code);
    if (!permissionId) {
      await queryInterface.bulkInsert('permissions', [{
        ...ASSIGN_PERMISSION,
        status: 'Active',
        is_system_permission: true,
        created_at: now,
        updated_at: now,
      }]);
      permissionId = await getPermissionId(queryInterface, Sequelize, ASSIGN_PERMISSION.permission_code);
    }

    const adminRoleId = await getRoleId(queryInterface, Sequelize, { name: 'Admin', roleCode: 'ADMIN' });
    const supervisorRoleId = await getRoleId(queryInterface, Sequelize, { name: 'Supervisor', roleCode: 'SUPERVISOR' });
    await grantPermission(queryInterface, Sequelize, adminRoleId, permissionId, now);
    await grantPermission(queryInterface, Sequelize, supervisorRoleId, permissionId, now);

    const viewAllId = await getPermissionId(queryInterface, Sequelize, 'jobcards.view_all');
    const dispatchSupervisorId = await getRoleId(queryInterface, Sequelize, {
      name: 'Dispatch Supervisor',
      roleCode: 'DISPATCH_SUPERVISOR',
    });
    if (viewAllId && dispatchSupervisorId) {
      await queryInterface.sequelize.query(
        `DELETE FROM role_permissions WHERE role_id = :roleId AND permission_id = :permissionId`,
        {
          replacements: { roleId: dispatchSupervisorId, permissionId: viewAllId },
        }
      );
    }
  },

  async down(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('job_cards');
    if (table.dispatch_assigned_by) {
      await queryInterface.removeColumn('job_cards', 'dispatch_assigned_by');
    }
    if (table.dispatch_assigned_at) {
      await queryInterface.removeColumn('job_cards', 'dispatch_assigned_at');
    }
    if (table.dispatch_user) {
      await queryInterface.removeColumn('job_cards', 'dispatch_user');
    }
    if (table.dispatch_user_id) {
      await queryInterface.removeColumn('job_cards', 'dispatch_user_id');
    }

    const permissionId = await getPermissionId(queryInterface, Sequelize, ASSIGN_PERMISSION.permission_code);
    if (permissionId) {
      await queryInterface.bulkDelete('role_permissions', { permission_id: permissionId });
      await queryInterface.bulkDelete('permissions', { id: permissionId });
    }
  },
};
