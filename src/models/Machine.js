const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Machine = sequelize.define('Machine', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  machine_code: {
    type: DataTypes.STRING(30),
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  type: {
    type: DataTypes.ENUM('Laser', 'Bending'),
    allowNull: false,
  },
  capacity: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  running_hours: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 0.00,
  },
  status: {
    type: DataTypes.ENUM('Active', 'Under Maintenance', 'Idle'),
    allowNull: false,
    defaultValue: 'Active',
  },
}, {
  tableName: 'machines',
});

module.exports = Machine;
