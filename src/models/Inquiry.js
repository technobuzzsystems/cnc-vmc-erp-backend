const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const Inquiry = sequelize.define(
  'Inquiry',
  {
    id: {
      type: DataTypes.INTEGER,
      autoIncrement: true,
      primaryKey: true,
    },
    inquiry_code: {
      type: DataTypes.STRING(30),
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
    part_name: {
      type: DataTypes.STRING(200),
      allowNull: true,
    },
    part_number: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    material_grade: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    quantity: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    revision_no: {
      type: DataTypes.INTEGER,
      allowNull: false,
      defaultValue: 1,
    },
    valid_until: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    customer_po_no: {
      type: DataTypes.STRING(100),
      allowNull: true,
    },
    customer_po_date: {
      type: DataTypes.DATEONLY,
      allowNull: true,
    },
    customer_po_file_url: {
      type: DataTypes.STRING(500),
      allowNull: true,
    },
    source: {
      type: DataTypes.ENUM('Email', 'WhatsApp', 'Manual'),
      allowNull: false,
      defaultValue: 'Manual',
    },
    status: {
      type: DataTypes.ENUM('Draft', 'Received', 'Estimated', 'Quoted', 'Revised', 'Approved', 'Converted', 'Rejected', 'Closed'),
      allowNull: false,
      defaultValue: 'Draft',
    },
    notes: {
      type: DataTypes.TEXT,
      allowNull: true,
    },
    process_flow: {
      type: DataTypes.JSONB,
      allowNull: true,
      defaultValue: null,
    },
    quote_type: {
      type: DataTypes.STRING(20),
      allowNull: false,
      defaultValue: 'SINGLE_PART',
    },
  },
  {
    tableName: 'inquiries',
  }
);

module.exports = Inquiry;
