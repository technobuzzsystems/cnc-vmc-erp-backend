'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'dispatch_status', {
      type: Sequelize.STRING(30),
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'tax_invoice_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'delivery_challan_invoice_id', {
      type: Sequelize.INTEGER,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'challan_number', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'challan_date', {
      type: Sequelize.DATEONLY,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'vehicle_number', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'driver_name', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'transporter_name', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'lr_number', {
      type: Sequelize.STRING,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'challan_remarks', {
      type: Sequelize.TEXT,
      allowNull: true,
    });

    await queryInterface.addColumn('job_cards', 'dispatched_at', {
      type: Sequelize.DATE,
      allowNull: true,
    });

    await queryInterface.sequelize.query(`
      UPDATE job_cards jc
      SET
        dispatch_status = 'ready_for_dispatch',
        tax_invoice_id = latest_invoice.id
      FROM (
        SELECT DISTINCT ON (i.job_card_id)
          i.job_card_id,
          i.id
        FROM invoices i
        WHERE i.invoice_type IN ('Tax Invoice', 'Proforma Invoice')
        ORDER BY i.job_card_id, i.created_at DESC
      ) AS latest_invoice
      WHERE jc.id = latest_invoice.job_card_id
        AND jc.status = 'Dispatch'
        AND jc.dispatch_status IS NULL
    `);

    await queryInterface.sequelize.query(`
      UPDATE job_cards jc
      SET dispatch_status = 'ready_to_dispatch'
      WHERE jc.status = 'Dispatch'
        AND jc.dispatch_status IS NULL
        AND (jc.challan_number IS NOT NULL OR jc.our_bill_challan IS NOT NULL)
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'dispatched_at');
    await queryInterface.removeColumn('job_cards', 'challan_remarks');
    await queryInterface.removeColumn('job_cards', 'lr_number');
    await queryInterface.removeColumn('job_cards', 'transporter_name');
    await queryInterface.removeColumn('job_cards', 'driver_name');
    await queryInterface.removeColumn('job_cards', 'vehicle_number');
    await queryInterface.removeColumn('job_cards', 'challan_date');
    await queryInterface.removeColumn('job_cards', 'challan_number');
    await queryInterface.removeColumn('job_cards', 'delivery_challan_invoice_id');
    await queryInterface.removeColumn('job_cards', 'tax_invoice_id');
    await queryInterface.removeColumn('job_cards', 'dispatch_status');
  },
};
