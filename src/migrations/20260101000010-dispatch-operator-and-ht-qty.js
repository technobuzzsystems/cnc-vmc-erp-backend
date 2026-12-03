'use strict';

/**
 * Adds:
 * 1. `dispatch_operator_id` and `dispatch_assigned_at` on `route_cards` (Admin assigns Dispatch Operator)
 * 2. `qty` on `route_card_heat_treatments` (tracks product quantity at each of the 5 Heat Treatment sub-processes)
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('route_cards', 'dispatch_operator_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('route_cards', 'dispatch_assigned_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('route_card_heat_treatments', 'qty', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 0,
    });

    await queryInterface.addIndex('route_cards', ['dispatch_operator_id']);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('route_card_heat_treatments', 'qty');
    await queryInterface.removeColumn('route_cards', 'dispatch_assigned_at');
    await queryInterface.removeColumn('route_cards', 'dispatch_operator_id');
  },
};
