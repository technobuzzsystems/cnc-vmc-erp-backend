'use strict';

/**
 * Optional per-job order for the process stages between raw material and final inspection.
 * Null keeps the original order, so existing job cards do not change.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('route_cards', 'process_sequence', {
      type: Sequelize.JSON,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('route_cards', 'process_sequence');
  },
};
