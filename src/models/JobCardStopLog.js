const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardStopLog = sequelize.define('JobCardStopLog', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'job_cards',
      key: 'id'
    },
    onDelete: 'CASCADE'
  },
  stage: {
    type: DataTypes.ENUM('Cutting', 'Bending'),
    allowNull: false,
  },
  stop_reason: {
    type: DataTypes.STRING(100),
    allowNull: false,
  },
  stop_reason_note: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  stopped_at: {
    type: DataTypes.DATE,
    allowNull: false,
  },
  stopped_by: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: {
      model: 'users',
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
  resumed_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  resumed_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: {
      model: 'users',
      key: 'id'
    },
    onDelete: 'SET NULL'
  },
}, {
  tableName: 'job_card_stop_logs',
  timestamps: true,
});

module.exports = JobCardStopLog;
