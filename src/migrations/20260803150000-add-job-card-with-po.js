'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.addColumn('job_cards', 'with_po', {
      type: Sequelize.BOOLEAN,
      allowNull: false,
      defaultValue: false,
    });

    await queryInterface.sequelize.query(`
      UPDATE job_cards
      SET with_po = true
      WHERE COALESCE(TRIM(customer_po_no), '') <> ''
         OR billing_date IS NOT NULL
    `);
  },

  async down(queryInterface) {
    await queryInterface.removeColumn('job_cards', 'with_po');
  },
};
