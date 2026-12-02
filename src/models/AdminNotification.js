const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const AdminNotification = sequelize.define('AdminNotification', {
  id: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  title: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  message: {
    type: DataTypes.TEXT,
    allowNull: false,
  },
  type: {
    type: DataTypes.STRING(100),
    allowNull: false,
    comment: 'e.g., CUSTOMER_BLOCKED, QC_REJECTED, JOB_DISPATCHED, CHARGES_ADDED',
  },
  link_type: {
    type: DataTypes.STRING(100),
    allowNull: true,
    comment: 'e.g., customer, job_card',
  },
  link_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  is_read: {
    type: DataTypes.BOOLEAN,
    defaultValue: false,
    allowNull: false,
  },
}, {
  tableName: 'admin_notifications',
  timestamps: true,
  createdAt: 'created_at',
  updatedAt: 'updated_at',
});

module.exports = AdminNotification;
