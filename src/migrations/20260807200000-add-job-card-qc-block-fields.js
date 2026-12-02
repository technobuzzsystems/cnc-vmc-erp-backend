'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'is_qc_blocked', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.addColumn('job_cards', 'qc_block_reason', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'qc_block_stage', {
      type: Sequelize.STRING(50),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'qc_blocked_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'qc_blocked_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addColumn('job_cards', 'qc_unblocked_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'qc_unblocked_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });

    await queryInterface.addIndex('job_cards', ['is_qc_blocked'], {
      name: 'job_cards_is_qc_blocked_idx',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeIndex('job_cards', 'job_cards_is_qc_blocked_idx');
    await queryInterface.removeColumn('job_cards', 'qc_unblocked_by');
    await queryInterface.removeColumn('job_cards', 'qc_unblocked_at');
    await queryInterface.removeColumn('job_cards', 'qc_blocked_by');
    await queryInterface.removeColumn('job_cards', 'qc_blocked_at');
    await queryInterface.removeColumn('job_cards', 'qc_block_stage');
    await queryInterface.removeColumn('job_cards', 'qc_block_reason');
    await queryInterface.removeColumn('job_cards', 'is_qc_blocked');
  },
};
