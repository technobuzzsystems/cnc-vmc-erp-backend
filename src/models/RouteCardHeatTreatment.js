const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardHeatTreatment = sequelize.define(
  'RouteCardHeatTreatment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    step_order: { type: DataTypes.INTEGER, allowNull: false },
    process_name: { type: DataTypes.STRING(100), allowNull: false },
    enabled: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
    mode: { type: DataTypes.STRING(20), allowNull: false, defaultValue: 'IN_HOUSE' }, // IN_HOUSE | VENDOR
    vendor_id: { type: DataTypes.INTEGER, allowNull: true },
    challan_no: { type: DataTypes.STRING(80), allowNull: true },
    qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    status: { type: DataTypes.STRING(30), allowNull: false, defaultValue: 'PENDING' },
    target_hardness: { type: DataTypes.STRING(60), allowNull: true },
    actual_hardness: { type: DataTypes.STRING(60), allowNull: true },
    temperature_c: { type: DataTypes.STRING(40), allowNull: true },
    furnace_or_vendor: { type: DataTypes.STRING(150), allowNull: true },
    batch_no: { type: DataTypes.STRING(80), allowNull: true },
    test_cert_no: { type: DataTypes.STRING(100), allowNull: true },
    test_cert_url: { type: DataTypes.STRING(500), allowNull: true },
    cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    sent_at: { type: DataTypes.DATE, allowNull: true },
    returned_at: { type: DataTypes.DATE, allowNull: true },
    started_at: { type: DataTypes.DATE, allowNull: true },
    completed_at: { type: DataTypes.DATE, allowNull: true },
    remarks: { type: DataTypes.TEXT, allowNull: true },
    performed_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    tableName: 'route_card_heat_treatments',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardHeatTreatment;
