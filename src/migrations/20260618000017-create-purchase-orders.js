const { DataTypes } = require('sequelize');

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.createTable('purchase_orders', {
      id: {
        type: DataTypes.UUID,
        defaultValue: Sequelize.literal('gen_random_uuid()'),
        primaryKey: true,
      },
      po_number: {
        type: DataTypes.STRING,
        allowNull: false,
        unique: true,
      },
      vendor_id: {
        type: DataTypes.UUID,
        allowNull: false,
        references: {
          model: 'vendor_master',
          key: 'id',
        },
        onUpdate: 'CASCADE',
        onDelete: 'RESTRICT',
      },
      po_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
      },
      expected_delivery_date: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
      remarks: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      subtotal: {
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

    await queryInterface.addIndex('purchase_orders', ['po_number'], { name: 'purchase_orders_po_number_idx' });
    await queryInterface.addIndex('purchase_orders', ['vendor_id'], { name: 'purchase_orders_vendor_id_idx' });
    await queryInterface.addIndex('purchase_orders', ['po_date'], { name: 'purchase_orders_po_date_idx' });
  },

  down: async (queryInterface) => {
    await queryInterface.dropTable('purchase_orders');
  },
};
