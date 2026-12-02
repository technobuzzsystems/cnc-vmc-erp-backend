const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardStageLog = sequelize.define('JobCardStageLog', {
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
  event: {
    type: DataTypes.STRING(40),
    allowNull: false,
  },
  attempt_no: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 1,
  },
  note: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  metadata: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  performed_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  occurred_at: {
    type: DataTypes.DATE,
    allowNull: false,
  },
}, {
  tableName: 'job_card_stage_logs',
  timestamps: true,
  underscored: true,
});

module.exports = JobCardStageLog;
