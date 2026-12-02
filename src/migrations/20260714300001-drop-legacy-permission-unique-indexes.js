'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    const legacyPermissionIndexes = [
      'permissions_permission_code_unique',
      'permissions_name_key',
      'permissions_name_unique',
    ];

    for (const indexName of legacyPermissionIndexes) {
      await queryInterface.sequelize.query(`DROP INDEX IF EXISTS "${indexName}"`);
    }
  },

  async down() {
    await queryInterface.sequelize.query(`
      CREATE UNIQUE INDEX IF NOT EXISTS permissions_permission_code_unique
      ON permissions (permission_code)
    `);
  },
};
