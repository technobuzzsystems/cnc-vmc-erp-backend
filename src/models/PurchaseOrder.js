const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const PurchaseOrder = sequelize.define('PurchaseOrder', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  po_number: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  vendor_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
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
  status: {
    type: DataTypes.ENUM('Ordered', 'Partial', 'Received'),
    allowNull: false,
    defaultValue: 'Ordered',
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
}, {
  tableName: 'purchase_orders',
});

module.exports = PurchaseOrder;
