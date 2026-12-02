const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardProcess = sequelize.define('JobCardProcess', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  particular: {
    type: DataTypes.ENUM('Job Qty', 'Bending Stroke', 'Welding Qty', 'Buffing Qty'),
    allowNull: false,
  },
  required_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  actual_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  remark: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  tableName: 'job_card_processes',
});

module.exports = JobCardProcess;
