'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(`
      UPDATE job_cards SET is_draft = false WHERE is_draft = true
    `);
  },

  async down() {
    // No rollback — draft status is no longer used.
  },
};
