'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'priority', {
      type: Sequelize.STRING(20),
      allowNull: false,
      defaultValue: 'Normal',
    });

    await queryInterface.addColumn('job_cards', 'pause_reason', {
      type: Sequelize.STRING(100),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'pause_reason_note', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'cutting_started_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'cutting_completed_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'cutting_completed_at');
    await queryInterface.removeColumn('job_cards', 'cutting_started_at');
    await queryInterface.removeColumn('job_cards', 'pause_reason_note');
    await queryInterface.removeColumn('job_cards', 'pause_reason');
    await queryInterface.removeColumn('job_cards', 'priority');
  },
};
