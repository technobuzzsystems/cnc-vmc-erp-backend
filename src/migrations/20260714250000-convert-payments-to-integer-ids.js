'use strict';

const { convertStandalonePk } = require('./utils/integerPkMigration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const currentYear = new Date().getFullYear();
      await queryInterface.addColumn('payments', 'id_int', { type: Sequelize.INTEGER, autoIncrement: true }, { transaction });
      await queryInterface.addColumn('payments', 'payment_code', { type: Sequelize.STRING(30), allowNull: true }, { transaction });
      await queryInterface.sequelize.query(
        `UPDATE payments SET payment_code = 'PAY-${currentYear}-' || LPAD(id_int::text, 6, '0') WHERE payment_code IS NULL;`,
        { transaction }
      );
      await queryInterface.changeColumn('payments', 'payment_code', { type: Sequelize.STRING(30), allowNull: false }, { transaction });
      await queryInterface.removeConstraint('payments', 'payments_pkey', { transaction });
      await queryInterface.removeColumn('payments', 'id', { transaction });
      await queryInterface.renameColumn('payments', 'id_int', 'id', { transaction });
      await queryInterface.addConstraint('payments', {
        fields: ['id'], type: 'primary key', name: 'payments_pkey', transaction,
      });
      await queryInterface.addIndex('payments', ['payment_code'], {
        name: 'payments_payment_code_unique', unique: true, transaction,
      });
      await queryInterface.sequelize.query(
        `SELECT setval(pg_get_serial_sequence('payments', 'id'), COALESCE((SELECT MAX(id) FROM payments), 1));`,
        { transaction }
      );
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
