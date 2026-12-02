'use strict';

const { DataTypes } = require('sequelize');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.addColumn('purchase_order_items', 'thickness', {
      type: DataTypes.DECIMAL(10, 4),
      allowNull: true,
    });
    await queryInterface.addColumn('purchase_order_items', 'thickness_unit', {
      type: DataTypes.STRING(10),
      allowNull: true,
      defaultValue: 'mm',
    });
    await queryInterface.addColumn('purchase_order_items', 'thickness_mm', {
      type: DataTypes.DECIMAL(10, 2),
      allowNull: true,
    });
    await queryInterface.addColumn('purchase_order_items', 'length_mm', {
      type: DataTypes.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn('purchase_order_items', 'width_mm', {
      type: DataTypes.INTEGER,
      allowNull: true,
    });
    await queryInterface.addColumn('purchase_order_items', 'receive_closed', {
      type: DataTypes.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.createTable('purchase_order_receipt_logs', {
      id: {
        type: DataTypes.INTEGER,
        autoIncrement: true,
        primaryKey: true,
        allowNull: false,
      },
      purchase_order_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'purchase_orders', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      purchase_order_item_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        references: { model: 'purchase_order_items', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      material_id: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'material_master', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      quantity_ordered: {
        type: DataTypes.DECIMAL(14, 3),
        allowNull: false,
      },
      quantity_received_before: {
        type: DataTypes.DECIMAL(14, 3),
        allowNull: false,
        defaultValue: 0,
      },
      quantity_received_now: {
        type: DataTypes.DECIMAL(14, 3),
        allowNull: false,
      },
      quantity_received_after: {
        type: DataTypes.DECIMAL(14, 3),
        allowNull: false,
      },
      ordered_thickness: {
        type: DataTypes.DECIMAL(10, 4),
        allowNull: true,
      },
      ordered_thickness_unit: {
        type: DataTypes.STRING(10),
        allowNull: true,
      },
      ordered_length_mm: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      ordered_width_mm: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      thickness: {
        type: DataTypes.DECIMAL(10, 4),
        allowNull: false,
      },
      thickness_unit: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: 'mm',
      },
      thickness_mm: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
      },
      length_mm: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      width_mm: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      variance_type: {
        type: DataTypes.ENUM('NONE', 'LESS', 'MORE', 'SIZE_CHANGE'),
        allowNull: false,
        defaultValue: 'NONE',
      },
      discrepancy_reason: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      is_final: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      created_by: {
        type: DataTypes.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: false,
      },
    });

    await queryInterface.addIndex('purchase_order_receipt_logs', ['purchase_order_id'], {
      name: 'po_receipt_logs_po_id_idx',
    });
    await queryInterface.addIndex('purchase_order_receipt_logs', ['purchase_order_item_id'], {
      name: 'po_receipt_logs_po_item_id_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('purchase_order_receipt_logs', 'po_receipt_logs_po_item_id_idx');
    await queryInterface.removeIndex('purchase_order_receipt_logs', 'po_receipt_logs_po_id_idx');
    await queryInterface.dropTable('purchase_order_receipt_logs');
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_purchase_order_receipt_logs_variance_type";'
    );

    await queryInterface.removeColumn('purchase_order_items', 'receive_closed');
    await queryInterface.removeColumn('purchase_order_items', 'width_mm');
    await queryInterface.removeColumn('purchase_order_items', 'length_mm');
    await queryInterface.removeColumn('purchase_order_items', 'thickness_mm');
    await queryInterface.removeColumn('purchase_order_items', 'thickness_unit');
    await queryInterface.removeColumn('purchase_order_items', 'thickness');
  },
};
