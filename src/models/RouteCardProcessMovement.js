const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardProcessMovement = sequelize.define(
  'RouteCardProcessMovement',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    process_type: { type: DataTypes.STRING(30), allowNull: false }, // HEAT_TREATMENT | RUSTING | COATING
    direction: { type: DataTypes.STRING(10), allowNull: false }, // OUT | IN
    mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'VENDOR' }, // IN_HOUSE | VENDOR
    vendor_id: { type: DataTypes.INTEGER, allowNull: true },
    vendor_or_dept_name: { type: DataTypes.STRING(180), allowNull: true },
    sub_type: { type: DataTypes.STRING(100), allowNull: true },
    challan_no: { type: DataTypes.STRING(80), allowNull: true },
    quantity: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    short_or_damaged_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    movement_date: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    expected_return_date: { type: DataTypes.DATEONLY, allowNull: true },
    vehicle_or_carrier: { type: DataTypes.STRING(120), allowNull: true },
    test_cert_or_batch_no: { type: DataTypes.STRING(100), allowNull: true },
    cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    remarks: { type: DataTypes.TEXT, allowNull: true },
    performed_by: { type: DataTypes.INTEGER, allowNull: true },
    performed_by_name: { type: DataTypes.STRING(120), allowNull: true },
  },
  {
    tableName: 'route_card_process_movements',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardProcessMovement;
