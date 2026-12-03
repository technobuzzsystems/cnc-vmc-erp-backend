const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RawMaterialStockLedger = sequelize.define(
  'RawMaterialStockLedger',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    rm_stock_id: { type: DataTypes.INTEGER, allowNull: false },
    transaction_type: {
      type: DataTypes.ENUM('IN', 'OUT', 'RETURN', 'ADJUSTMENT'),
      allowNull: false,
    },
    quantity: { type: DataTypes.DECIMAL(12, 3), allowNull: false },
    weight_kg: { type: DataTypes.DECIMAL(12, 3), allowNull: true, defaultValue: 0 },
    balance_after: { type: DataTypes.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
    heat_number: { type: DataTypes.STRING(100), allowNull: true },
    reference_type: {
      type: DataTypes.STRING(50),
      allowNull: true,
      comment: 'PURCHASE_ORDER | ROUTE_CARD_ISSUE | RM_QC_RETURN | MANUAL',
    },
    reference_id: { type: DataTypes.INTEGER, allowNull: true },
    remarks: { type: DataTypes.TEXT, allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    tableName: 'raw_material_stock_ledgers',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RawMaterialStockLedger;
