'use strict';

const { convertParentPkWithChildren } = require('./utils/integerPkMigration');

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();
    try {
      const currentYear = new Date().getFullYear();
      await queryInterface.addColumn(
        'unit_master',
        'id_int',
        { type: Sequelize.INTEGER, autoIncrement: true },
        { transaction }
      );
      await queryInterface.addColumn(
        'unit_master',
        'unit_code',
        { type: Sequelize.STRING(30), allowNull: true },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `UPDATE unit_master SET unit_code = 'UNT-${currentYear}-' || LPAD(id_int::text, 6, '0') WHERE unit_code IS NULL;`,
        { transaction }
      );
      await queryInterface.changeColumn(
        'unit_master',
        'unit_code',
        { type: Sequelize.STRING(30), allowNull: false },
        { transaction }
      );

      for (const { table, column, allowNull } of [
        { table: 'item_master', column: 'unit_id', allowNull: false },
        { table: 'purchase_order_items', column: 'unit_id', allowNull: false },
      ]) {
        await queryInterface.sequelize.query(
          `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${table}_${column}_fkey";`,
          { transaction }
        );
        await queryInterface.addColumn(table, `${column}_int`, { type: Sequelize.INTEGER, allowNull: true }, { transaction });
        await queryInterface.sequelize.query(
          `UPDATE "${table}" AS child SET "${column}_int" = parent.id_int
           FROM unit_master AS parent WHERE child."${column}" IS NOT NULL AND child."${column}"::text = parent.id::text;`,
          { transaction }
        );
        await queryInterface.removeColumn(table, column, { transaction });
        await queryInterface.renameColumn(table, `${column}_int`, column, { transaction });
        await queryInterface.changeColumn(table, column, { type: Sequelize.INTEGER, allowNull }, { transaction });
      }

      await queryInterface.removeConstraint('unit_master', 'unit_master_pkey', { transaction });
      await queryInterface.removeColumn('unit_master', 'id', { transaction });
      await queryInterface.renameColumn('unit_master', 'id_int', 'id', { transaction });
      await queryInterface.addConstraint('unit_master', {
        fields: ['id'], type: 'primary key', name: 'unit_master_pkey', transaction,
      });
      await queryInterface.addIndex('unit_master', ['unit_code'], {
        name: 'unit_master_unit_code_unique', unique: true, transaction,
      });

      for (const { table, column } of [
        { table: 'item_master', column: 'unit_id' },
        { table: 'purchase_order_items', column: 'unit_id' },
      ]) {
        await queryInterface.addConstraint(table, {
          fields: [column], type: 'foreign key', name: `${table}_${column}_fkey`,
          references: { table: 'unit_master', field: 'id' },
          onUpdate: 'CASCADE', onDelete: 'RESTRICT', transaction,
        });
      }

      await queryInterface.sequelize.query(
        `SELECT setval(pg_get_serial_sequence('unit_master', 'id'), COALESCE((SELECT MAX(id) FROM unit_master), 1));`,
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
