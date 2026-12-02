'use strict';

const { convertStandalonePk } = require('./utils/integerPkMigration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      await convertStandalonePk(queryInterface, Sequelize, { table: 'job_card_processes' }, transaction);
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },
  async down() {
    throw new Error('Down migration not supported.');
  },
};
