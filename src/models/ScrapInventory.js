const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ScrapInventory = sequelize.define('ScrapInventory', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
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
  quantity_on_hand: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
    comment: 'Number of usable scrap/offcut pieces available',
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
  tableName: 'scrap_inventories',
});

module.exports = ScrapInventory;
