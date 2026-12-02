const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const JobCardAttachment = sequelize.define('JobCardAttachment', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  job_card_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  attachment_type: {
    type: DataTypes.STRING(30),
    allowNull: false,
  },
  filename: {
    type: DataTypes.STRING(255),
    allowNull: false,
  },
  file_path: {
    type: DataTypes.STRING(500),
    allowNull: false,
  },
  file_size: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
  uploaded_by: {
    type: DataTypes.INTEGER,
    allowNull: true,
  },
}, {
  tableName: 'job_card_attachments',
});

module.exports = JobCardAttachment;
