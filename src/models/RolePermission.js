const { DataTypes } = require('sequelize');
const { sequelize } = require('../config/database');

const RolePermission = sequelize.define('RolePermission', {
  id: {
    type: DataTypes.INTEGER,
    autoIncrement: true,
    primaryKey: true,
  },
  role_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
  permission_id: {
    type: DataTypes.INTEGER,
    allowNull: false,
  },
}, {
  tableName: 'role_permissions',
  indexes: [
    {
      unique: true,
      fields: ['role_id', 'permission_id'],
      name: 'role_permissions_role_permission_unique',
    },
    {
      fields: ['role_id'],
      name: 'role_permissions_role_id_idx',
    },
    {
      fields: ['permission_id'],
      name: 'role_permissions_permission_id_idx',
    },
  ],
});

module.exports = RolePermission;
