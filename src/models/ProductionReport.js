const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const ProductionReport = sequelize.define('ProductionReport', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  report_code: {
    type: DataTypes.STRING(30),
    allowNull: false,
    unique: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  build_time: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
  trade_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  job_num: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  client_name: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  plate_num: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  material_name: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  thickness: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  sheet_size: {
    type: DataTypes.STRING,
    allowNull: false,
  },
  cutting_size: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  num_of_sheets: {
    type: DataTypes.DECIMAL(10, 2),
    allowNull: false,
    defaultValue: 1,
  },
  utilization_rate: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: true,
  },
  scrap_rate: {
    type: DataTypes.DECIMAL(5, 2),
    allowNull: true,
  },
  waste_weight_kg: {
    type: DataTypes.DECIMAL(8, 3),
    allowNull: true,
  },
  cut_length_m: {
    type: DataTypes.DECIMAL(10, 3),
    allowNull: false,
  },
  cutting_time_seconds: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  punch_num: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  punch_time_seconds: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  total_time_seconds: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  sheet_price: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0.000,
  },
  cutting_price: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0.000,
  },
  working_price: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0.000,
  },
  punch_price: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0.000,
  },
  total_price: {
    type: DataTypes.DECIMAL(12, 3),
    allowNull: false,
    defaultValue: 0.000,
  },
  nesting_layout_data: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  parsing_method: {
    type: DataTypes.STRING(20),
    allowNull: true,
  },
  parsing_status: {
    type: DataTypes.STRING(20),
    allowNull: false,
    defaultValue: 'CONFIRMED',
  },
  original_filename: {
    type: DataTypes.STRING(255),
    allowNull: true,
  },
  file_mime_type: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  source_file_path: {
    type: DataTypes.STRING(500),
    allowNull: true,
  },
  attachment_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  raw_extracted_text: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  parsed_payload: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  field_confidence: {
    type: DataTypes.JSONB,
    allowNull: true,
  },
  created_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'production_reports',
});

module.exports = ProductionReport;
