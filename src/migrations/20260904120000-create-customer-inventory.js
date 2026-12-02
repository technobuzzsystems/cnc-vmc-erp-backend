'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.createTable('customer_sheet_stocks', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      customer_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'customers', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      material_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'material_master', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      thickness: {
        type: Sequelize.DECIMAL(10, 4),
        allowNull: false,
      },
      thickness_unit: {
        type: Sequelize.STRING(10),
        allowNull: false,
        defaultValue: 'mm',
      },
      thickness_mm: {
        type: Sequelize.DECIMAL(6, 2),
        allowNull: false,
      },
      length_mm: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      width_mm: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      quantity_on_hand: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      min_stock_level: {
        type: Sequelize.INTEGER,
        allowNull: false,
        defaultValue: 0,
      },
      remarks: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      created_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex(
      'customer_sheet_stocks',
      ['customer_id', 'material_id', 'thickness_mm', 'length_mm', 'width_mm'],
      {
        unique: true,
        name: 'customer_sheet_stocks_unique_sku',
      }
    );

    await queryInterface.createTable('customer_sheet_stock_ledger', {
      id: {
        type: Sequelize.INTEGER,
        autoIncrement: true,
        primaryKey: true,
      },
      customer_sheet_stock_id: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: 'customer_sheet_stocks', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      transaction_type: {
        type: Sequelize.ENUM('IN', 'OUT', 'ADJUST'),
        allowNull: false,
      },
      quantity: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      balance_after: {
        type: Sequelize.INTEGER,
        allowNull: false,
      },
      reference_type: {
        type: Sequelize.STRING(40),
        allowNull: true,
      },
      reference_id: {
        type: Sequelize.INTEGER,
        allowNull: true,
      },
      notes: {
        type: Sequelize.STRING(500),
        allowNull: true,
      },
      created_by: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      created_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
      updated_at: {
        type: Sequelize.DATE,
        allowNull: false,
        defaultValue: Sequelize.literal('CURRENT_TIMESTAMP'),
      },
    });

    await queryInterface.addIndex('customer_sheet_stock_ledger', ['customer_sheet_stock_id', 'created_at'], {
      name: 'customer_sheet_stock_ledger_stock_created_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.dropTable('customer_sheet_stock_ledger');
    await queryInterface.dropTable('customer_sheet_stocks');
  },
};
