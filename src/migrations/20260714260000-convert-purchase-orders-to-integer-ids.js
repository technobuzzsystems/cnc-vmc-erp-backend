'use strict';

const { convertParentPkWithChildren } = require('./utils/integerPkMigration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await convertParentPkWithChildren(queryInterface, Sequelize, {
        parentTable: 'purchase_orders',
        childConfigs: [
          { table: 'purchase_order_items', column: 'purchase_order_id', allowNull: false },
        ],
        onDelete: 'CASCADE',
      }, transaction);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
  async down() {
    throw new Error('Down migration not supported.');
  },
};
