const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RouteCardAttachment = sequelize.define(
  'RouteCardAttachment',
  {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    route_card_id: { type: DataTypes.INTEGER, allowNull: false },
    doc_type: {
      type: DataTypes.STRING(50),
      allowNull: false,
      defaultValue: 'OTHER',
      comment: 'CUSTOMER_PO | DRAWING_CAD | DRAWING_STEP | RM_TEST_CERT | HT_TEST_CERT | COATING_CHALLAN | QC_REPORT | FINAL_INSPECTION_CERT | DISPATCH_DOC | OTHER',
    },
    stage: { type: DataTypes.STRING(40), allowNull: true },
    filename: { type: DataTypes.STRING(255), allowNull: false },
    file_path: { type: DataTypes.STRING(500), allowNull: false },
    mime_type: { type: DataTypes.STRING(120), allowNull: true },
    file_size: { type: DataTypes.INTEGER, allowNull: true },
    notes: { type: DataTypes.TEXT, allowNull: true },
    uploaded_by: { type: DataTypes.INTEGER, allowNull: true },
  },
  {
    tableName: 'route_card_attachments',
    timestamps: true,
    underscored: true,
  }
);

module.exports = RouteCardAttachment;
