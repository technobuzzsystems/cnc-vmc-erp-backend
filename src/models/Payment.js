const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Payment = sequelize.define('Payment', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  payment_code: {
    type: DataTypes.STRING(30),
    allowNull: false,
    unique: true,
  },
  invoice_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  customer_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  amount: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
    defaultValue: 0.00,
  },
  payment_date: {
    type: DataTypes.DATEONLY,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  payment_mode: {
    type: DataTypes.ENUM('Cash', 'Bank Transfer', 'Cheque', 'UPI'),
    allowNull: false,
    defaultValue: 'Bank Transfer',
  },
  reference_no: {
    type: DataTypes.STRING,
    allowNull: true,
  },
}, {
  tableName: 'payments',
});

module.exports = Payment;
