'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.removeColumn('customers', 'unit_rate');
    await queryInterface.removeColumn('customers', 'material_rate');
    await queryInterface.removeColumn('customers', 'punch_rate');
    await queryInterface.removeColumn('customers', 'bend_rate');
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.addColumn('customers', 'unit_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
    });
    await queryInterface.addColumn('customers', 'material_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
    });
    await queryInterface.addColumn('customers', 'punch_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
    });
    await queryInterface.addColumn('customers', 'bend_rate', {
      type: Sequelize.DECIMAL(18, 8),
      allowNull: true,
    });
  },
};
