'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE job_cards
      SET status = 'Invoicing'
      WHERE status = 'Charges'
        AND (
          with_po = true
          OR (customer_po_no IS NOT NULL AND BTRIM(customer_po_no) <> '')
        )
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE job_cards
      SET status = 'Charges'
      WHERE status = 'Invoicing'
        AND tax_invoice_id IS NULL
        AND (
          with_po = true
          OR (customer_po_no IS NOT NULL AND BTRIM(customer_po_no) <> '')
        )
    `);
  },
};
