'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('customers', 'unit_rate', {
      type: Sequelize.DECIMAL(12, 2),
      allowNull: true,
      defaultValue: null,
      comment: 'Default price per part (₹) — auto-applied to job charges after QC when set',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('customers', 'unit_rate');
  },
};
