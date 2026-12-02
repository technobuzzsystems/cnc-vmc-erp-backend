'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('production_reports', 'num_of_sheets', {
      type: Sequelize.DECIMAL(10, 2),
      allowNull: false,
      defaultValue: 1,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.changeColumn('production_reports', 'num_of_sheets', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 1,
    });
  }
};
