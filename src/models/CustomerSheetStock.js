const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const CustomerSheetStock = sequelize.define('CustomerSheetStock', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  customer_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  material_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  thickness: {
    type: DataTypes.DECIMAL(10, 4),
    allowNull: false,
  },
  thickness_unit: {
    type: DataTypes.STRING(10),
    allowNull: false,
    defaultValue: 'mm',
    validate: {
      isIn: [['mm', 'cm', 'inch']],
    },
  },
  thickness_mm: {
    type: DataTypes.DECIMAL(6, 2),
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
  quantity_on_hand: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  min_stock_level: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  remarks: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'customer_sheet_stocks',
});

module.exports = CustomerSheetStock;
