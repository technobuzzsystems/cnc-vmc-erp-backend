'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('customers', 'is_blocked', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('customers', 'blocked_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('customers', 'blocked_reason', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('customers', 'blocked_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
    await queryInterface.addColumn('customers', 'unblocked_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
    await queryInterface.addColumn('customers', 'unblocked_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addIndex('customers', ['is_blocked'], {
      name: 'customers_is_blocked_idx',
    });

    await queryInterface.addColumn('email_settings', 'overdue_block_enabled', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: true,
    });
    await queryInterface.addColumn('email_settings', 'overdue_block_days', {
      type: Sequelize.INTEGER,
      allowNull: false,
      defaultValue: 30,
    });

    await queryInterface.sequelize.query(
      `UPDATE email_settings
       SET overdue_block_enabled = TRUE,
           overdue_block_days = 30
       WHERE overdue_block_days IS NULL OR overdue_block_days = 0`
    );
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('email_settings', 'overdue_block_days');
    await queryInterface.removeColumn('email_settings', 'overdue_block_enabled');
    await queryInterface.removeIndex('customers', 'customers_is_blocked_idx');
    await queryInterface.removeColumn('customers', 'unblocked_by');
    await queryInterface.removeColumn('customers', 'unblocked_at');
    await queryInterface.removeColumn('customers', 'blocked_by');
    await queryInterface.removeColumn('customers', 'blocked_reason');
    await queryInterface.removeColumn('customers', 'blocked_at');
    await queryInterface.removeColumn('customers', 'is_blocked');
  },
};
