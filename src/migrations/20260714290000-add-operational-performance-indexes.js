'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS job_cards_status_created_at_idx ON job_cards (status, created_at DESC);
      CREATE INDEX IF NOT EXISTS job_cards_customer_id_idx ON job_cards (customer_id);
      CREATE INDEX IF NOT EXISTS job_cards_drawing_id_idx ON job_cards (drawing_id);

      CREATE INDEX IF NOT EXISTS production_reports_job_card_id_idx ON production_reports (job_card_id);
      CREATE INDEX IF NOT EXISTS production_reports_created_at_idx ON production_reports (created_at DESC);

      CREATE INDEX IF NOT EXISTS invoices_customer_id_idx ON invoices (customer_id);
      CREATE INDEX IF NOT EXISTS invoices_job_card_id_idx ON invoices (job_card_id);
      CREATE INDEX IF NOT EXISTS invoices_status_idx ON invoices (status);

      CREATE INDEX IF NOT EXISTS payments_invoice_id_idx ON payments (invoice_id);
      CREATE INDEX IF NOT EXISTS payments_customer_id_idx ON payments (customer_id);
      CREATE INDEX IF NOT EXISTS payments_payment_date_idx ON payments (payment_date DESC);

      CREATE INDEX IF NOT EXISTS purchase_orders_created_at_idx ON purchase_orders (created_at DESC);
    `);
  },

  async down() {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS job_cards_status_created_at_idx;
      DROP INDEX IF EXISTS job_cards_customer_id_idx;
      DROP INDEX IF EXISTS job_cards_drawing_id_idx;
      DROP INDEX IF EXISTS production_reports_job_card_id_idx;
      DROP INDEX IF EXISTS production_reports_created_at_idx;
      DROP INDEX IF EXISTS invoices_customer_id_idx;
      DROP INDEX IF EXISTS invoices_job_card_id_idx;
      DROP INDEX IF EXISTS invoices_status_idx;
      DROP INDEX IF EXISTS payments_invoice_id_idx;
      DROP INDEX IF EXISTS payments_customer_id_idx;
      DROP INDEX IF EXISTS payments_payment_date_idx;
      DROP INDEX IF EXISTS purchase_orders_created_at_idx;
    `);
  },
};
