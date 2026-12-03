const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const DEFAULT_REMINDER_DAYS = [7, 15, 30];

const EmailSetting = sequelize.define('EmailSetting', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  reminders_enabled: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  reminder_days: {
    type: DataTypes.JSONB,
    allowNull: false,
    defaultValue: DEFAULT_REMINDER_DAYS,
  },
  dispatch_subject: {
    type: DataTypes.STRING(500),
    allowNull: false,
    defaultValue: 'Your Order Has Been Dispatched | CNC & VMC ERP',
  },
  reminder_subject: {
    type: DataTypes.STRING(500),
    allowNull: false,
    defaultValue: 'Payment Reminder | Invoice {{invoice_number}}',
  },
  company_logo_url: {
    type: DataTypes.STRING(1000),
    allowNull: true,
  },
  company_signature: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  bank_details: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  contact_phone: {
    type: DataTypes.STRING(50),
    allowNull: true,
    defaultValue: '',
  },
  contact_email: {
    type: DataTypes.STRING(255),
    allowNull: true,
    defaultValue: 'sales@cncvmcerp.com',
  },
  contact_address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  contact_website: {
    type: DataTypes.STRING(255),
    allowNull: true,
    defaultValue: 'www.cncvmcerp.com',
  },
  dispatch_template: {
    type: DataTypes.TEXT,
    allowNull: true,
    comment: 'Optional custom HTML override for dispatch emails',
  },
  reminder_template: {
    type: DataTypes.TEXT,
    allowNull: true,
    comment: 'Optional custom HTML override for reminder emails',
  },
  overdue_block_enabled: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: true,
  },
  overdue_block_days: {
    type: DataTypes.INTEGER,
    allowNull: false,
    defaultValue: 30,
    comment: 'Block customer when unpaid invoice age reaches this many days',
  },
  updated_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'email_settings',
});

EmailSetting.DEFAULT_REMINDER_DAYS = DEFAULT_REMINDER_DAYS;
EmailSetting.DEFAULT_OVERDUE_BLOCK_DAYS = 30;

module.exports = EmailSetting;
