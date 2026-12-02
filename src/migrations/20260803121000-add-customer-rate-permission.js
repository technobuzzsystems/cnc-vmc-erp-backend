'use strict';

const RATE_PERMISSION = {
  module: 'Customers',
  name: 'Assign Rate',
  permission_code: 'customers.rate.manage',
  description: 'Set customer-wise unit rate used for automatic job charging',
};

const ROLE_CODES = ['Admin'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    const [existing] = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
      {
        replacements: { code: RATE_PERMISSION.permission_code },
        type: Sequelize.QueryTypes.SELECT,
      }
    );

    let permissionId = existing?.id;

    if (!permissionId) {
      await queryInterface.bulkInsert('permissions', [{
        ...RATE_PERMISSION,
        status: 'Active',
        is_system_permission: true,
        created_at: now,
        updated_at: now,
      }]);

      const [created] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
        {
          replacements: { code: RATE_PERMISSION.permission_code },
          type: Sequelize.QueryTypes.SELECT,
        }
      );
      permissionId = created?.id;
    }

    if (!permissionId) return;

    for (const roleName of ROLE_CODES) {
      const [role] = await queryInterface.sequelize.query(
        `SELECT id FROM roles WHERE name = :name LIMIT 1`,
        {
          replacements: { name: roleName },
          type: Sequelize.QueryTypes.SELECT,
        }
      );

      if (!role?.id) continue;

      const [link] = await queryInterface.sequelize.query(
        `SELECT id FROM role_permissions WHERE role_id = :roleId AND permission_id = :permissionId LIMIT 1`,
        {
          replacements: { roleId: role.id, permissionId },
          type: Sequelize.QueryTypes.SELECT,
        }
      );

      if (!link?.id) {
        await queryInterface.bulkInsert('role_permissions', [{
          role_id: role.id,
          permission_id: permissionId,
          created_at: now,
          updated_at: now,
        }]);
      }
    }
  },

  async down(queryInterface, Sequelize) {
    const [permission] = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
      {
        replacements: { code: RATE_PERMISSION.permission_code },
        type: Sequelize.QueryTypes.SELECT,
      }
    );

    if (permission?.id) {
      await queryInterface.bulkDelete('role_permissions', { permission_id: permission.id });
      await queryInterface.bulkDelete('permissions', { id: permission.id });
    }
  },
};
