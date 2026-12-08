'use strict';

/**
 * CNC and VMC can be turned off per job card.
 * Existing cards default to both required, so current jobs keep CNC then VMC.
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('route_cards', 'cnc_required', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
    await queryInterface.addColumn('route_cards', 'vmc_required', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('route_cards', 'vmc_required');
    await queryInterface.removeColumn('route_cards', 'cnc_required');
  },
};
