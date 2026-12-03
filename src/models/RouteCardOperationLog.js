const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardOperationLog = sequelize.define(
  'RouteCardOperationLog',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    stage: {
      type: DataTypes.STRING(30),
      allowNull: false,
      comment: 'ROUGHING | CNC_QC | VMC_QC',
    },
    run_no: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 1 },
    is_rework: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
    machine_id: { type: DataTypes.INTEGER, allowNull: true },
    machine_name: { type: DataTypes.STRING(120), allowNull: true },
    operator_id: { type: DataTypes.INTEGER, allowNull: true },
    operator_name: { type: DataTypes.STRING(120), allowNull: true },
    program_no: { type: DataTypes.STRING(100), allowNull: true },
    status: {
      type: DataTypes.STRING(30),
      allowNull: false,
      defaultValue: 'IN_PROGRESS',
      comment: 'IN_PROGRESS | COMPLETED | PAUSED',
    },
    started_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    ended_at: { type: DataTypes.DATE, allowNull: true },
    run_time_mins: { type: DataTypes.DECIMAL(10, 2), allowNull: false, defaultValue: 0 },
    input_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    output_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    machine_hourly_rate: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    operation_cost: { type: DataTypes.DECIMAL(12, 2), allowNull: false, defaultValue: 0 },
    remarks: { type: DataTypes.TEXT, allowNull: true },
  },
  {
    tableName: 'route_card_operation_logs',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardOperationLog;
