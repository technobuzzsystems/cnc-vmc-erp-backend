'use strict';

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    await queryInterface.changeColumn('customers', 'name', {
      type: Sequelize.STRING(150),
      allowNull: true,
    });
  },

  async down(queryInterface, Sequelize) {
    // Before reverting, we must ensure there are no null values
    await queryInterface.sequelize.query(
      `UPDATE "customers" SET "name" = "company_name" WHERE "name" IS NULL;`
    );
    await queryInterface.changeColumn('customers', 'name', {
      type: Sequelize.STRING(150),
      allowNull: false,
    });
  }
};
