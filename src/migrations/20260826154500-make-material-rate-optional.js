'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('material_master', 'material_rate', {
      type: Sequelize.DECIMAL(12, 4),
      allowNull: true,
      defaultValue: null,
    });
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(
      'UPDATE material_master SET material_rate = 0 WHERE material_rate IS NULL'
    );
    await queryInterface.changeColumn('material_master', 'material_rate', {
      type: Sequelize.DECIMAL(12, 4),
      allowNull: false,
      defaultValue: 0,
    });
  },
};

