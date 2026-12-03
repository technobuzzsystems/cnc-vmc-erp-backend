const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const EMAIL_TYPES = [
  'Dispatch',
  'Reminder',
  'Invoice',
  'Quotation',
  'PurchaseOrder',
  'ProductionComplete',
  'RouteCardStatus',
  'Welcome',
  'PasswordReset',
  'CustomerRegistration',
  'Other',
];

const DELIVERY_STATUSES = ['Pending', 'Sent', 'Failed'];

const EmailLog = sequelize.define(
  'EmailLog',
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    customer_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    route_card_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    invoice_id: {
      type: DataTypes.INTEGER,
      allowNull: true,
    },
    email_type: {
      type: DataTypes.ENUM(...EMAIL_TYPES),
      allowNull: false,
      defaultValue: 'Other',
    },
    recipient_email: {
      type: DataTypes.STRING(255),
      allowNull: false,
    },
    subject: {
      type: DataTypes.STRING(500),
      allowNull: false,
    },
    body_html: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    sent_at: {
      type: DataTypes.DATE,
      allowNull: true,
    },
    delivery_status: {
      type: DataTypes.ENUM(...DELIVERY_STATUSES),
      allowNull: false,
      defaultValue: 'Pending',
    },
    error_message: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    retry_count: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 0,
    },
    reminder_day: {
      type: DataTypes.INTEGER,
      allowNull: true,
      comment: 'Reminder interval day (e.g. 7, 15, 30) for duplicate prevention',
    },
    metadata: {
      type: DataTypes.JSONB,
      allowNull: true,
    },
  },
  {
    tableName: 'email_logs',
  }
);

EmailLog.EMAIL_TYPES = EMAIL_TYPES;
EmailLog.DELIVERY_STATUSES = DELIVERY_STATUSES;

module.exports = EmailLog;
