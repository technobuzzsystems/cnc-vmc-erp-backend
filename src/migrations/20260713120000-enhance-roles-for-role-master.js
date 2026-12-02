'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('roles', 'role_code', {
      type: Sequelize.STRING(50),
      allowNull: true,
    });
    await queryInterface.addColumn('roles', 'description', {
      type: Sequelize.STRING(500),
      allowNull: true,
    });
    await queryInterface.addColumn('roles', 'status', {
      type: Sequelize.ENUM('Active', 'Inactive'),
      allowNull: false,
      defaultValue: 'Active',
    });
    await queryInterface.addColumn('roles', 'is_system_role', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('roles', 'created_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('roles', 'updated_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('roles', 'deleted_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.sequelize.query(`
      UPDATE roles SET role_code = 'ADMIN', is_system_role = true, status = 'Active'
      WHERE name = 'Admin' AND role_code IS NULL
    `);

    await queryInterface.changeColumn('roles', 'role_code', {
      type: Sequelize.STRING(50),
      allowNull: false,
    });

    // Replace table-level unique on name with partial unique for soft deletes.
    try {
      await queryInterface.removeConstraint('roles', 'roles_name_key');
    } catch (_) {
      // Constraint name may differ across environments.
    }
    try {
      await queryInterface.removeIndex('roles', 'roles_name_idx');
    } catch (_) {
      // Index may not exist.
    }

    await queryInterface.addIndex('roles', ['role_code'], {
      unique: true,
      name: 'roles_role_code_unique',
      where: { deleted_at: null },
    });
    await queryInterface.addIndex('roles', ['name'], {
      unique: true,
      name: 'roles_name_active_unique',
      where: { deleted_at: null },
    });
    await queryInterface.addIndex('roles', ['status'], { name: 'roles_status_idx' });
    await queryInterface.addIndex('roles', ['is_system_role'], { name: 'roles_is_system_role_idx' });
    await queryInterface.addIndex('roles', ['deleted_at'], { name: 'roles_deleted_at_idx' });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('roles', 'roles_deleted_at_idx');
    await queryInterface.removeIndex('roles', 'roles_is_system_role_idx');
    await queryInterface.removeIndex('roles', 'roles_status_idx');
    await queryInterface.removeIndex('roles', 'roles_name_active_unique');
    await queryInterface.removeIndex('roles', 'roles_role_code_unique');
    await queryInterface.removeColumn('roles', 'deleted_at');
    await queryInterface.removeColumn('roles', 'updated_by');
    await queryInterface.removeColumn('roles', 'created_by');
    await queryInterface.removeColumn('roles', 'is_system_role');
    await queryInterface.removeColumn('roles', 'status');
    await queryInterface.removeColumn('roles', 'description');
    await queryInterface.removeColumn('roles', 'role_code');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_roles_status";');
    await queryInterface.addIndex('roles', ['name'], { unique: true, name: 'roles_name_idx' });
  },
};
