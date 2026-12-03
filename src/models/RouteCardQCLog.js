const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardQCLog = sequelize.define(
  'RouteCardQCLog',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    qc_gate: { type: DataTypes.STRING(40), allowNull: false }, // RM_QC | CNC_QC | VMC_QC | FINAL_INSPECTION
    decision: { type: DataTypes.STRING(20), allowNull: false }, // PASS | REWORK | REJECT | HOLD
    action_taken: { type: DataTypes.STRING(40), allowNull: true }, // PROCEED | REWORK | HOLD_RETURN_VENDOR | SCRAP | HOLD
    inspected_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    passed_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rework_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rejected_qty: { type: DataTypes.INTEGER, allowNull: false, defaultValue: 0 },
    rework_target_stage: { type: DataTypes.STRING(40), allowNull: true },
    defect_reason: { type: DataTypes.STRING(250), allowNull: true },
    dimension_notes: { type: DataTypes.TEXT, allowNull: true },
    material_grade_verified: { type: DataTypes.BOOLEAN, allowNull: true },
    heat_number_verified: { type: DataTypes.BOOLEAN, allowNull: true },
    test_cert_verified: { type: DataTypes.BOOLEAN, allowNull: true },
    visual_check_passed: { type: DataTypes.BOOLEAN, allowNull: true },
    coating_check_passed: { type: DataTypes.BOOLEAN, allowNull: true },
    checklist_json: { type: DataTypes.JSONB, allowNull: true },
    certificate_no: { type: DataTypes.STRING(80), allowNull: true },
    inspector_id: { type: DataTypes.INTEGER, allowNull: true },
    inspector_name: { type: DataTypes.STRING(120), allowNull: true },
    inspected_at: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
  },
  {
    tableName: 'route_card_qc_logs',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardQCLog;
