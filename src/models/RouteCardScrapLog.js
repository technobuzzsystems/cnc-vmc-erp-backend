const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardScrapLog = sequelize.define(
  'RouteCardScrapLog',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    qc_log_id: { type: DataTypes.INTEGER, allowNull: true },
    stage: {
      type: DataTypes.STRING(40),
      allowNull: false,
      comment: 'CNC_QC | VMC_QC | FINAL_INSPECTION | RM_QC',
    },
    rejected_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    scrap_weight_kg: { type: DataTypes.DECIMAL(12, 3), allowNull: true, defaultValue: 0 },
    scrap_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    defect_category: { type: DataTypes.STRING(100), allowNull: true },
    defect_reason: { type: DataTypes.TEXT, allowNull: true },
    disposition: {
      type: DataTypes.STRING(40),
      allowNull: false,
      defaultValue: 'SCRAP',
      comment: 'SCRAP | RETURN_TO_VENDOR | RECLAIM',
    },
    logged_by: { type: DataTypes.INTEGER, allowNull: true },
    logged_by_name: { type: DataTypes.STRING(120), allowNull: true },
    logged_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  {
    tableName: 'route_card_scrap_logs',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardScrapLog;
