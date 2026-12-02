'use strict';

const { DataTypes } = require('sequelize');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.addColumn('item_master', 'material_id', {
      type: DataTypes.INTEGER,
      allowNull: true,
      references: {
        model: 'material_master',
        key: 'id',
      },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
    await queryInterface.addIndex('item_master', ['material_id'], {
      name: 'item_master_material_id_idx',
    });

    await queryInterface.addColumn('purchase_order_items', 'quantity_received', {
      type: DataTypes.DECIMAL(14, 3),
      allowNull: false,
      defaultValue: 0,
    });

    await queryInterface.addColumn('purchase_orders', 'status', {
      type: DataTypes.ENUM('Ordered', 'Partial', 'Received'),
      allowNull: false,
      defaultValue: 'Ordered',
    });
    await queryInterface.addIndex('purchase_orders', ['status'], {
      name: 'purchase_orders_status_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('purchase_orders', 'purchase_orders_status_idx');
    await queryInterface.removeColumn('purchase_orders', 'status');
    await queryInterface.sequelize.query(
      'DROP TYPE IF EXISTS "enum_purchase_orders_status";'
    );

    await queryInterface.removeColumn('purchase_order_items', 'quantity_received');

    await queryInterface.removeIndex('item_master', 'item_master_material_id_idx');
    await queryInterface.removeColumn('item_master', 'material_id');
  },
};
