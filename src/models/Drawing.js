const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Drawing = sequelize.define('Drawing', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  drawing_code: {
    type: DataTypes.STRING(20),
    allowNull: false,
    unique: true,
  },
  inquiry_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  filename: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  file_path: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  file_type: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  version: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
  is_approved: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  approved_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'drawings',
});

module.exports = Drawing;
