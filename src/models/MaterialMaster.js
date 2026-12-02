const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const MaterialMaster = sequelize.define('MaterialMaster', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  material_code: {
    type: DataTypes.STRING(30),
    allowNull: false,
    unique: true,
  },
  material_name: {
    type: DataTypes.STRING,
    allowNull: false,
    unique: true,
  },
  material_rate: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: true,
  },
  density: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: false,
    defaultValue: 0,
  },
}, {
  tableName: 'material_master',
});

module.exports = MaterialMaster;
