const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardStageLog = sequelize.define(
  'RouteCardStageLog',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    from_stage: { type: DataTypes.STRING(40), allowNull: true },
    to_stage: { type: DataTypes.STRING(40), allowNull: false },
    action: { type: DataTypes.STRING(60), allowNull: false },
    notes: { type: DataTypes.TEXT, allowNull: true },
    performed_by: { type: DataTypes.INTEGER, allowNull: true },
    performed_by_name: { type: DataTypes.STRING(120), allowNull: true },
  },
  {
    tableName: 'route_card_stage_logs',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardStageLog;
