'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface) {
    await queryInterface.sequelize.query(
      `UPDATE job_card_attachments SET attachment_type = 'PRODUCTION_REPORT' WHERE attachment_type = 'NESTING_REPORT'`
    );
  },

  async down(queryInterface) {
    await queryInterface.sequelize.query(
      `UPDATE job_card_attachments SET attachment_type = 'NESTING_REPORT' WHERE attachment_type = 'PRODUCTION_REPORT'`
    );
  },
};
