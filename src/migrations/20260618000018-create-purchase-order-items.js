const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('purchase_order_items', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      purchase_order_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
          model: 'purchase_orders',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'CASCADE',
      },
      item_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
          model: 'item_master',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      item_name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      unit_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
          model: 'unit_master',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      quantity: {
        type: DataTypes.DECIMAL(14, 3),
        allowNull: false,
      },
      last_purchase_price: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
      },
      current_purchase_price: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
      },
      gst_applicable: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      gst_percentage: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      cgst_pct: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      sgst_pct: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      igst_pct: {
        type: DataTypes.DECIMAL(5, 2),
        allowNull: false,
        defaultValue: 0,
      },
      amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
      },
      cgst_amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
      },
      sgst_amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
      },
      igst_amount: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
      },
      total_gst: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
      },
      grand_total: {
        type: DataTypes.DECIMAL(14, 2),
        allowNull: false,
        defaultValue: 0,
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

    await queryInterface.addIndex('purchase_order_items', ['purchase_order_id'], {
      name: 'purchase_order_items_purchase_order_id_idx',
    });
    await queryInterface.addIndex('purchase_order_items', ['item_id'], {
      name: 'purchase_order_items_item_id_idx',
    });
    await queryInterface.addIndex('purchase_order_items', ['item_id', 'created_at'], {
      name: 'purchase_order_items_item_id_created_at_idx',
    });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('purchase_order_items');
  },
};
