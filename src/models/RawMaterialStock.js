const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RawMaterialStock = sequelize.define(
  'RawMaterialStock',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    material_id: { type: DataTypes.INTEGER, allowNull: true },
    material_name: { type: DataTypes.STRING(150), allowNull: false },
    grade: { type: DataTypes.STRING(80), allowNull: false },
    shape: { type: DataTypes.STRING(60), allowNull: false, defaultValue: 'Round Bar' },
    dimensions: { type: DataTypes.STRING(120), allowNull: true },
    heat_number: { type: DataTypes.STRING(100), allowNull: false },
    batch_number: { type: DataTypes.STRING(100), allowNull: true },
    supplier_vendor_id: { type: DataTypes.INTEGER, allowNull: true },
    purchase_order_id: { type: DataTypes.INTEGER, allowNull: true },
    quantity_available: { type: DataTypes.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
    min_stock_level: { type: DataTypes.DECIMAL(12, 3), allowNull: false, defaultValue: 0 },
    weight_kg: { type: DataTypes.DECIMAL(12, 3), allowNull: true, defaultValue: 0 },
    unit_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    unit: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'KG' },
    location: { type: DataTypes.STRING(100), allowNull: true },
    test_cert_no: { type: DataTypes.STRING(100), allowNull: true },
    test_cert_url: { type: DataTypes.STRING(500), allowNull: true },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: 'AVAILABLE',
    },
    remarks: { type: DataTypes.TEXT, allowNull: true },
    created_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    tableName: 'raw_material_stocks',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RawMaterialStock;
