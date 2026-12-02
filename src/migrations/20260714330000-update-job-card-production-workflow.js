'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.sequelize.query(`
      UPDATE job_cards SET status = 'Cutting QC' WHERE status = 'QC';
      UPDATE job_cards SET status = 'Invoicing' WHERE status = 'Invoiced';
    `);

    await queryInterface.addColumn('job_cards', 'is_paused', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.addColumn('job_cards', 'bending_machine_no', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE job_cards SET status = 'QC' WHERE status = 'Cutting QC';
      UPDATE job_cards SET status = 'Invoiced' WHERE status = 'Invoicing';
    `);

    await queryInterface.removeColumn('job_cards', 'bending_machine_no');
    await queryInterface.removeColumn('job_cards', 'is_paused');
  },
};
