const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Inquiry = sequelize.define('Inquiry', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  inquiry_code: {
    type: DataTypes.STRING(20),
    allowNull: false,
    unique: true,
  },
  customer_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  company_name: {
    type: DataTypes.STRING(200),
    allowNull: true,
  },
  customer_name: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  mobile: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  gst_number: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  source: {
    type: DataTypes.ENUM('Email', 'WhatsApp', 'Manual'),
    allowNull: false,
    defaultValue: 'Manual',
  },
  status: {
    type: DataTypes.ENUM('Received', 'Estimated', 'Quoted', 'Approved', 'Rejected', 'Closed'),
    allowNull: false,
    defaultValue: 'Received',
  },
  notes: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
}, {
  tableName: 'inquiries',
});

module.exports = Inquiry;
