const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const UnitMaster = sequelize.define('UnitMaster', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  unit_code: {
    type: DataTypes.STRING(30),
    allowNull: false,
    unique: true,
  },
  unit_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  short_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
}, {
  tableName: 'unit_master',
});

module.exports = UnitMaster;
