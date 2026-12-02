'use strict';

const { convertParentPkWithChildren } = require('./utils/integerPkMigration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      await convertParentPkWithChildren(queryInterface, Sequelize, {
        parentTable: 'permissions',
        childConfigs: [
          { table: 'role_permissions', column: 'permission_id', allowNull: false },
        ],
        codeField: 'permission_code',
        codePrefix: 'PRM',
        onDelete: 'CASCADE',
      }, transaction);

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Down migration not supported for permission integer ID conversion.');
  },
};
