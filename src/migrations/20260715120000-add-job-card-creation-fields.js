'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'job_date', {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'is_draft', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });
    await queryInterface.addColumn('job_cards', 'customer_email', {
      type: Sequelize.STRING(255),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'invoice_number', {
      type: Sequelize.STRING(100),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'invoice_date', {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'bill_number', {
      type: Sequelize.STRING(100),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'bill_date', {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'cutting_status', {
      type: Sequelize.STRING(30),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'cutting_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'bending_status', {
      type: Sequelize.STRING(30),
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'bending_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'cutting_qc_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });
    await queryInterface.addColumn('job_cards', 'bending_qc_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.sequelize.query(`
      UPDATE job_cards SET job_date = DATE(created_at) WHERE job_date IS NULL
    `);
  },

  async down(queryInterface) {
    const columns = [
      'job_date',
      'is_draft',
      'customer_email',
      'invoice_number',
      'invoice_date',
      'bill_number',
      'bill_date',
      'cutting_status',
      'cutting_remarks',
      'bending_status',
      'bending_remarks',
      'cutting_qc_remarks',
      'bending_qc_remarks',
    ];
    for (const column of columns) {
      await queryInterface.removeColumn('job_cards', column);
    }
  },
};
