const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardReworkOrder = sequelize.define('JobCardReworkOrder', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  stage: {
    type: DataTypes.STRING(40),
    allowNull: false,
  },
  material_source: {
    type: DataTypes.STRING(40),
    allowNull: false,
  },
  rework_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  status: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'open',
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'job_card_rework_orders',
  timestamps: true,
  underscored: true,
});

module.exports = JobCardReworkOrder;
