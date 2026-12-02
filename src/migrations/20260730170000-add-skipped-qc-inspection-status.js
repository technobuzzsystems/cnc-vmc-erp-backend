'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      ALTER TYPE "enum_qc_inspections_status" ADD VALUE IF NOT EXISTS 'Skipped';
    `);
  },

  async down() {
    // PostgreSQL does not support removing enum values safely.
  },
};
