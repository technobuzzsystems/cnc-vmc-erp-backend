const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const QCInspection = sequelize.define('QCInspection', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  inspection_type: {
    type: DataTypes.ENUM('Cutting', 'Bending', 'Other'),
    allowNull: false,
    defaultValue: 'Cutting',
  },
  status: {
    type: DataTypes.ENUM('Draft', 'Passed', 'Rejected', 'Rework', 'Skipped', 'Completed'),
    allowNull: false,
    defaultValue: 'Draft',
  },
  inspector_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  inspected_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  start_time: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  end_time: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  accepted_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  rejected_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  rework_qty: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 0,
  },
  remarks: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  dimensional_inspection: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  visual_inspection: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
}, {
  tableName: 'qc_inspections',
  timestamps: true,
  underscored: true,
});

module.exports = QCInspection;
