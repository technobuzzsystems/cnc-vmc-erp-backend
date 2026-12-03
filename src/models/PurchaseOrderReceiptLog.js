const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const PurchaseOrderReceiptLog = sequelize.define(
  'PurchaseOrderReceiptLog',
  {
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
    rm_stock_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    material_grade: {
      type: DataTypes.STRING(80),
      allowNull: true,
    },
    shape: {
      type: DataTypes.STRING(60),
      allowNull: true,
    },
    dimensions: {
      type: DataTypes.STRING(120),
      allowNull: true,
    },
    heat_number: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    batch_number: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    test_cert_no: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    weight_kg: {
      type: DataTypes.DECIMAL(12, 3),
      allowNull: true,
      defaultValue: 0,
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
    variance_type: {
      type: DataTypes.ENUM('NONE', 'LESS', 'MORE', 'SPEC_CHANGE'),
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
  },
  {
    tableName: 'purchase_order_receipt_logs',
  }
);

module.exports = PurchaseOrderReceiptLog;
