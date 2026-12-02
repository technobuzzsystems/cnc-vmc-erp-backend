'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.addColumn('job_cards', 'fabrication_required', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('job_cards', 'fabrication_qty', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'powder_coating_required', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('job_cards', 'powder_coating_qty', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  down: async (queryInterface, Sequelize) => {
    await queryInterface.removeColumn('job_cards', 'fabrication_required');
    await queryInterface.removeColumn('job_cards', 'fabrication_qty');
    await queryInterface.removeColumn('job_cards', 'powder_coating_required');
    await queryInterface.removeColumn('job_cards', 'powder_coating_qty');
  }
};
