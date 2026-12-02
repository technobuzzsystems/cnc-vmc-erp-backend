const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const PurchaseOrderReceiptLog = sequelize.define('PurchaseOrderReceiptLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  purchase_order_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  purchase_order_item_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  material_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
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
  quantity_accepted: {
    type: DataTypes.DECIMAL(14, 3),
    allowNull: false,
    defaultValue: 0,
  },
  quantity_rejected: {
    type: DataTypes.DECIMAL(14, 3),
    allowNull: false,
    defaultValue: 0,
  },
  quantity_returned: {
    type: DataTypes.DECIMAL(14, 3),
    allowNull: false,
    defaultValue: 0,
  },
  rejection_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  return_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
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
  },
}, {
  tableName: 'purchase_order_receipt_logs',
});

module.exports = PurchaseOrderReceiptLog;
