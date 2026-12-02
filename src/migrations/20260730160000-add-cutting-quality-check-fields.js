'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'cutting_qc_actual_qty', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'cutting_qc_qty_deviation_reason', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'cutting_qc_quality_check_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'cutting_qc_quality_check_by', {
      type: Sequelize.INTEGER,
      allowNull: true,
      references: { model: 'users', key: 'id' },
      onUpdate: 'CASCADE',
      onDelete: 'SET NULL',
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'cutting_qc_quality_check_by');
    await queryInterface.removeColumn('job_cards', 'cutting_qc_quality_check_at');
    await queryInterface.removeColumn('job_cards', 'cutting_qc_qty_deviation_reason');
    await queryInterface.removeColumn('job_cards', 'cutting_qc_actual_qty');
  },
};
