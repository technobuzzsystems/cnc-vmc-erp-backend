'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'bending_qc_status', {
      type: Sequelize.STRING(20),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'bending_qc_reject_reason', {
      type: Sequelize.STRING(100),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'bending_qc_reject_note', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'bending_qc_passed_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'bending_qc_rejected_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.sequelize.query(`
      UPDATE job_cards
      SET bending_qc_status = 'pending'
      WHERE status = 'Bending QC' AND bending_qc_status IS NULL
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'bending_qc_rejected_at');
    await queryInterface.removeColumn('job_cards', 'bending_qc_passed_at');
    await queryInterface.removeColumn('job_cards', 'bending_qc_reject_note');
    await queryInterface.removeColumn('job_cards', 'bending_qc_reject_reason');
    await queryInterface.removeColumn('job_cards', 'bending_qc_status');
  },
};
