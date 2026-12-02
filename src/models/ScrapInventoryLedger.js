const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ScrapInventoryLedger = sequelize.define('ScrapInventoryLedger', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  scrap_inventory_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  transaction_type: {
    type: DataTypes.ENUM('IN', 'OUT'),
    allowNull: false,
  },
  quantity: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  reference_type: {
    type: DataTypes.STRING(50),
    allowNull: true,
    comment: 'e.g. JobCard Rework, Manual Entry',
  },
  reference_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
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
  tableName: 'scrap_inventory_ledgers',
});

module.exports = ScrapInventoryLedger;
