'use strict';

/**
 * Creates `route_card_process_movements` table for full IN / OUT stock ledger tracking
 * across Heat Treatment, Rusting, and Coating (both In-House and Outsourced Vendor).
 */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('route_card_process_movements', {
      id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
      route_card_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'route_cards', key: 'id' },
        onDelete: 'CASCADE',
      },
      process_type: {
        type: Sequelize.STRING(30), // HEAT_TREATMENT | RUSTING | COATING
        allowNull: false,
      },
      direction: {
        type: Sequelize.STRING(10), // OUT | IN
        allowNull: false,
      },
      mode: {
        type: Sequelize.STRING(20), // IN_HOUSE | VENDOR
        allowNull: false,
        defaultValue: 'VENDOR',
      },
      vendor_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'vendor_master', key: 'id' },
        onDelete: 'SET NULL',
      },
      vendor_or_dept_name: {
        type: Sequelize.STRING(180),
        allowNull: true,
      },
      sub_type: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      challan_no: {
        type: Sequelize.STRING(80),
        allowNull: true,
      },
      quantity: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      short_or_damaged_qty: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      movement_date: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.fn('NOW'),
      },
      expected_return_date: {
        type: Sequelize.DATEONLY,
        allowNull: true,
      },
      vehicle_or_carrier: {
        type: Sequelize.STRING(120),
        allowNull: true,
      },
      test_cert_or_batch_no: {
        type: Sequelize.STRING(100),
        allowNull: true,
      },
      cost: {
        type: Sequelize.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0,
      },
      remarks: {
        type: Sequelize.TEXT,
        allowNull: true,
      },
      performed_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onDelete: 'SET NULL',
      },
      performed_by_name: {
        type: Sequelize.STRING(120),
        allowNull: true,
      },
      created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
      updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
    });

    await queryInterface.addIndex('route_card_process_movements', ['route_card_id', 'process_type']);
    await queryInterface.addIndex('route_card_process_movements', ['process_type', 'direction']);
    await queryInterface.addIndex('route_card_process_movements', ['vendor_id']);
  },

  async down(queryInterface) {
    await queryInterface.dropTable('route_card_process_movements');
  },
};
