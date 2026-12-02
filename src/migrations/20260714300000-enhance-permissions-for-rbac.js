'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const permissionsTable = await queryInterface.describeTable('permissions');

    if (!permissionsTable.status) {
      await queryInterface.addColumn('permissions', 'status', {
        type: Sequelize.ENUM('Active', 'Inactive'),
        allowNull: false,
        defaultValue: 'Active',
      });
    }

    if (!permissionsTable.is_system_permission) {
      await queryInterface.addColumn('permissions', 'is_system_permission', {
        type: Sequelize.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      });
    }

    if (!permissionsTable.created_by) {
      await queryInterface.addColumn('permissions', 'created_by', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }

    if (!permissionsTable.updated_by) {
      await queryInterface.addColumn('permissions', 'updated_by', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }

    if (!permissionsTable.deleted_at) {
      await queryInterface.addColumn('permissions', 'deleted_at', {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }

    await queryInterface.sequelize.query(`
      UPDATE permissions
      SET module = 'General'
      WHERE module IS NULL OR TRIM(module) = ''
    `);

    // Legacy auto-generated PRM-* codes are incompatible with semantic RBAC codes.
    await queryInterface.sequelize.query(`
      UPDATE permissions
      SET deleted_at = CURRENT_TIMESTAMP, status = 'Inactive'
      WHERE permission_code LIKE 'PRM-%' AND deleted_at IS NULL
    `);

    await queryInterface.changeColumn('permissions', 'module', {
      type: Sequelize.STRING(100),
      allowNull: false,
    });

    await queryInterface.changeColumn('permissions', 'name', {
      type: Sequelize.STRING(100),
      allowNull: false,
    });

    await queryInterface.changeColumn('permissions', 'permission_code', {
      type: Sequelize.STRING(100),
      allowNull: false,
    });

    await queryInterface.changeColumn('permissions', 'description', {
      type: Sequelize.STRING(500),
      allowNull: true,
    });

    const dropUniqueConstraints = async (tableName, columnName) => {
      const [constraints] = await queryInterface.sequelize.query(`
        SELECT con.conname
        FROM pg_constraint con
        INNER JOIN pg_class rel ON rel.oid = con.conrelid
        INNER JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY(con.conkey)
        WHERE rel.relname = '${tableName}'
          AND con.contype = 'u'
          AND att.attname = '${columnName}'
      `);

      for (const row of constraints) {
        await queryInterface.sequelize.query(
          `ALTER TABLE ${tableName} DROP CONSTRAINT IF EXISTS "${row.conname}"`
        );
      }
    };

    await dropUniqueConstraints('permissions', 'permission_code');
    await dropUniqueConstraints('permissions', 'name');

    const legacyPermissionIndexes = [
      'permissions_permission_code_unique',
      'permissions_name_key',
      'permissions_name_unique',
    ];
    for (const indexName of legacyPermissionIndexes) {
      await queryInterface.sequelize.query(`DROP INDEX IF EXISTS "${indexName}"`);
    }

    const permissionIndexes = await queryInterface.showIndex('permissions');
    const permissionIndexNames = permissionIndexes.map((index) => index.name);

    if (!permissionIndexNames.includes('permissions_permission_code_active_unique')) {
      await queryInterface.addIndex('permissions', ['permission_code'], {
        unique: true,
        name: 'permissions_permission_code_active_unique',
        where: { deleted_at: null },
      });
    }

    if (!permissionIndexNames.includes('permissions_module_name_active_unique')) {
      await queryInterface.addIndex('permissions', ['module', 'name'], {
        unique: true,
        name: 'permissions_module_name_active_unique',
        where: { deleted_at: null },
      });
    }

    if (!permissionIndexNames.includes('permissions_module_idx')) {
      await queryInterface.addIndex('permissions', ['module'], { name: 'permissions_module_idx' });
    }

    if (!permissionIndexNames.includes('permissions_status_idx')) {
      await queryInterface.addIndex('permissions', ['status'], { name: 'permissions_status_idx' });
    }

    if (!permissionIndexNames.includes('permissions_deleted_at_idx')) {
      await queryInterface.addIndex('permissions', ['deleted_at'], { name: 'permissions_deleted_at_idx' });
    }

    const rolePermissionIndexes = await queryInterface.showIndex('role_permissions');
    const rolePermissionIndexNames = rolePermissionIndexes.map((index) => index.name);

    if (!rolePermissionIndexNames.includes('role_permissions_role_id_idx')) {
      await queryInterface.addIndex('role_permissions', ['role_id'], { name: 'role_permissions_role_id_idx' });
    }

    if (!rolePermissionIndexNames.includes('role_permissions_permission_id_idx')) {
      await queryInterface.addIndex('role_permissions', ['permission_id'], {
        name: 'role_permissions_permission_id_idx',
      });
    }

    if (!rolePermissionIndexNames.includes('role_permissions_role_permission_unique')) {
      await queryInterface.addIndex('role_permissions', ['role_id', 'permission_id'], {
        unique: true,
        name: 'role_permissions_role_permission_unique',
      });
    }

    const auditLogsTable = await queryInterface.describeTable('audit_logs');
    if (auditLogsTable.entity_id && auditLogsTable.entity_id.type === 'UUID') {
      await queryInterface.sequelize.query(`
        ALTER TABLE audit_logs
        ALTER COLUMN entity_id TYPE INTEGER
        USING NULL::integer
      `);
    }
  },

  async down(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      ALTER TABLE audit_logs
      ALTER COLUMN entity_id TYPE UUID
      USING NULL::uuid
    `);

    await queryInterface.removeIndex('role_permissions', 'role_permissions_role_permission_unique');
    await queryInterface.removeIndex('role_permissions', 'role_permissions_permission_id_idx');
    await queryInterface.removeIndex('role_permissions', 'role_permissions_role_id_idx');

    await queryInterface.removeIndex('permissions', 'permissions_deleted_at_idx');
    await queryInterface.removeIndex('permissions', 'permissions_status_idx');
    await queryInterface.removeIndex('permissions', 'permissions_module_idx');
    await queryInterface.removeIndex('permissions', 'permissions_module_name_active_unique');
    await queryInterface.removeIndex('permissions', 'permissions_permission_code_active_unique');

    await queryInterface.changeColumn('permissions', 'description', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.changeColumn('permissions', 'permission_code', {
      type: Sequelize.STRING(30),
      allowNull: false,
    });

    await queryInterface.changeColumn('permissions', 'name', {
      type: Sequelize.STRING,
      allowNull: false,
    });

    await queryInterface.changeColumn('permissions', 'module', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.removeColumn('permissions', 'deleted_at');
    await queryInterface.removeColumn('permissions', 'updated_by');
    await queryInterface.removeColumn('permissions', 'created_by');
    await queryInterface.removeColumn('permissions', 'is_system_permission');
    await queryInterface.removeColumn('permissions', 'status');
    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_permissions_status";');

    await queryInterface.addIndex('permissions', ['permission_code'], { unique: true });
    await queryInterface.addIndex('permissions', ['name'], { unique: true });
  },
};
