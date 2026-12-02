const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ItemMaster = sequelize.define('ItemMaster', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  item_code: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  short_code: {
    type: DataTypes.STRING(30),
    allowNull: false,
    unique: true,
  },
  item_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  description: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  category: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  unit_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  vendor_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  material_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  gst_applicable: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  gst_type: {
    type: DataTypes.STRING,
    allowNull: true,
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
}, {
  tableName: 'item_master',
});

module.exports = ItemMaster;
