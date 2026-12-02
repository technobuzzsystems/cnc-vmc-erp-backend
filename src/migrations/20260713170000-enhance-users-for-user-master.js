'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const table = await queryInterface.describeTable('users');

    if (!table.full_name) {
      await queryInterface.addColumn('users', 'full_name', {
        type: Sequelize.STRING(150),
        allowNull: true,
      });
    }

    if (!table.status) {
      await queryInterface.addColumn('users', 'status', {
        type: Sequelize.ENUM('Active', 'Inactive'),
        allowNull: false,
        defaultValue: 'Active',
      });
    }

    if (!table.created_by) {
      await queryInterface.addColumn('users', 'created_by', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }

    if (!table.updated_by) {
      await queryInterface.addColumn('users', 'updated_by', {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: 'users', key: 'id' },
        onUpdate: 'CASCADE',
        onDelete: 'SET NULL',
      });
    }

    if (!table.deleted_at) {
      await queryInterface.addColumn('users', 'deleted_at', {
        type: Sequelize.DATE,
        allowNull: true,
      });
    }

    await queryInterface.sequelize.query(`
      UPDATE users
      SET full_name = username
      WHERE full_name IS NULL
    `);

    if (table.full_name?.allowNull !== false) {
      await queryInterface.changeColumn('users', 'full_name', {
        type: Sequelize.STRING(150),
        allowNull: false,
      });
    }

    const indexes = await queryInterface.showIndex('users');
    const indexNames = new Set(indexes.map((idx) => idx.name));

    const removeConstraintIfExists = async (name) => {
      try {
        await queryInterface.removeConstraint('users', name);
      } catch (_) {
        // Constraint name may differ across environments.
      }
    };

    if (indexNames.has('users_username_key')) {
      await removeConstraintIfExists('users_username_key');
    }
    if (indexNames.has('users_email_key')) {
      await removeConstraintIfExists('users_email_key');
    }
    if (indexNames.has('users_user_code_key')) {
      await removeConstraintIfExists('users_user_code_key');
    }

    if (!indexNames.has('users_username_active_unique')) {
      await queryInterface.addIndex('users', ['username'], {
        unique: true,
        name: 'users_username_active_unique',
        where: { deleted_at: null },
      });
    }

    if (!indexNames.has('users_email_active_unique')) {
      await queryInterface.addIndex('users', ['email'], {
        unique: true,
        name: 'users_email_active_unique',
        where: { deleted_at: null },
      });
    }

    if (!indexNames.has('users_user_code_active_unique')) {
      await queryInterface.addIndex('users', ['user_code'], {
        unique: true,
        name: 'users_user_code_active_unique',
        where: { deleted_at: null },
      });
    }

    if (!indexNames.has('users_status_idx')) {
      await queryInterface.addIndex('users', ['status'], { name: 'users_status_idx' });
    }

    if (!indexNames.has('users_role_id_idx')) {
      try {
        await queryInterface.addIndex('users', ['role_id'], { name: 'users_role_id_idx' });
      } catch (_) {
        // Index may already exist from role_id migration.
      }
    }

    if (!indexNames.has('users_deleted_at_idx')) {
      await queryInterface.addIndex('users', ['deleted_at'], { name: 'users_deleted_at_idx' });
    }

    if (!indexNames.has('users_full_name_idx')) {
      await queryInterface.addIndex('users', ['full_name'], { name: 'users_full_name_idx' });
    }
  },

  async down(queryInterface) {
    const indexes = await queryInterface.showIndex('users');
    const indexNames = new Set(indexes.map((idx) => idx.name));

    const removeIndexIfExists = async (name) => {
      if (indexNames.has(name)) {
        await queryInterface.removeIndex('users', name);
      }
    };

    await removeIndexIfExists('users_full_name_idx');
    await removeIndexIfExists('users_deleted_at_idx');
    await removeIndexIfExists('users_role_id_idx');
    await removeIndexIfExists('users_status_idx');
    await removeIndexIfExists('users_user_code_active_unique');
    await removeIndexIfExists('users_email_active_unique');
    await removeIndexIfExists('users_username_active_unique');

    const table = await queryInterface.describeTable('users');
    if (table.deleted_at) await queryInterface.removeColumn('users', 'deleted_at');
    if (table.updated_by) await queryInterface.removeColumn('users', 'updated_by');
    if (table.created_by) await queryInterface.removeColumn('users', 'created_by');
    if (table.status) await queryInterface.removeColumn('users', 'status');
    if (table.full_name) await queryInterface.removeColumn('users', 'full_name');

    await queryInterface.sequelize.query('DROP TYPE IF EXISTS "enum_users_status";');
  },
};
