'use strict';

const CHARGE_PERMISSIONS = [
  {
    module: 'Production Workflow',
    name: 'Charges View',
    permission_code: 'production.charges.view',
    description: 'View jobs awaiting charge marking',
  },
  {
    module: 'Production Workflow',
    name: 'Charges Manage',
    permission_code: 'production.charges.manage',
    description: 'Mark job qty and unit price before invoicing',
  },
];

const ROLE_CODES = ['Admin', 'Accountant', 'Designer'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const now = new Date();

    for (const permission of CHARGE_PERMISSIONS) {
      const [existing] = await queryInterface.sequelize.query(
        `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
        {
          replacements: { code: permission.permission_code },
          type: Sequelize.QueryTypes.SELECT,
        }
      );

      let permissionId = existing?.id;

      if (!permissionId) {
        await queryInterface.bulkInsert('permissions', [{
          ...permission,
          status: 'Active',
          is_system_permission: true,
          created_at: now,
          updated_at: now,
        }]);

        const [created] = await queryInterface.sequelize.query(
          `SELECT id FROM permissions WHERE permission_code = :code LIMIT 1`,
          {
            replacements: { code: permission.permission_code },
            type: Sequelize.QueryTypes.SELECT,
          }
        );
        permissionId = created?.id;
      }

      if (!permissionId) continue;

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
    }
  },

  async down(queryInterface, Sequelize) {
    const codes = CHARGE_PERMISSIONS.map((item) => item.permission_code);
    const permissions = await queryInterface.sequelize.query(
      `SELECT id FROM permissions WHERE permission_code IN (:codes)`,
      {
        replacements: { codes },
        type: Sequelize.QueryTypes.SELECT,
      }
    );

    const permissionIds = permissions.map((row) => row.id);
    if (permissionIds.length) {
      await queryInterface.bulkDelete('role_permissions', {
        permission_id: permissionIds,
      });
      await queryInterface.bulkDelete('permissions', {
        id: permissionIds,
      });
    }
  },
};
