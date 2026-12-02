'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      CREATE INDEX IF NOT EXISTS customers_email_idx ON customers (email);
      CREATE INDEX IF NOT EXISTS customers_outstanding_amount_idx ON customers (outstanding_amount DESC);
      CREATE INDEX IF NOT EXISTS customers_created_at_idx ON customers (created_at DESC);
    `);
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(`
      DROP INDEX IF EXISTS customers_email_idx;
      DROP INDEX IF EXISTS customers_outstanding_amount_idx;
      DROP INDEX IF EXISTS customers_created_at_idx;
    `);
  },
};
