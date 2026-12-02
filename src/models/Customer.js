const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Customer = sequelize.define('Customer', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  customer_code: {
    type: DataTypes.STRING(20),
    allowNull: false,
    unique: true,
  },
  name: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  company_name: {
    type: DataTypes.STRING(200),
    allowNull: false,
  },
  gst_number: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  contact_person: {
    type: DataTypes.STRING(150),
    allowNull: true,
  },
  mobile: {
    type: DataTypes.STRING(20),
    allowNull: false,
  },
  alternate_mobile: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  email: {
    type: DataTypes.STRING,
    allowNull: true,
    validate: {
      isEmail: true,
    },
  },
  address: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  outstanding_amount: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
    defaultValue: 0.00,
  },
  cutting_rate: {
    type: DataTypes.DECIMAL(18, 8),
    allowNull: true,
    defaultValue: null,
    comment: 'Cutting rate ₹ per mm × thickness (customer-specific)',
  },
  is_blocked: {
    type: DataTypes.BOOLEAN,
    allowNull: false,
    defaultValue: false,
  },
  blocked_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  blocked_reason: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  blocked_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  unblocked_at: {
    type: DataTypes.DATE,
    allowNull: true,
  },
  unblocked_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'customers',
});

module.exports = Customer;
