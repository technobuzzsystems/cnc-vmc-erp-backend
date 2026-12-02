const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const SheetStockLedger = sequelize.define('SheetStockLedger', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  sheet_stock_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  transaction_type: {
    type: DataTypes.ENUM('IN', 'OUT', 'ADJUST'),
    allowNull: false,
  },
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  balance_after: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  reference_type: {
    type: DataTypes.STRING(40),
    allowNull: true,
  },
  reference_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  notes: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'sheet_stock_ledger',
});

module.exports = SheetStockLedger;
