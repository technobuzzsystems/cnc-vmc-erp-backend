'use strict';

const CHILD_TABLES = ['job_card_processes', 'production_reports', 'invoices'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      for (const table of CHILD_TABLES) {
        await queryInterface.sequelize.query(
          `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${table}_job_card_id_fkey";`,
          { transaction }
        );
      }

      await queryInterface.addColumn(
        'job_cards',
        'id_int',
        { type: Sequelize.INTEGER, autoIncrement: true },
        { transaction }
      );

      for (const table of CHILD_TABLES) {
        await queryInterface.addColumn(
          table,
          'job_card_id_int',
          { type: Sequelize.INTEGER, allowNull: true },
          { transaction }
        );

        await queryInterface.sequelize.query(
          `UPDATE "${table}" AS child
           SET job_card_id_int = job_card.id_int
           FROM job_cards AS job_card
           WHERE child.job_card_id IS NOT NULL
             AND child.job_card_id::text = job_card.id::text;`,
          { transaction }
        );

        await queryInterface.removeColumn(table, 'job_card_id', { transaction });
        await queryInterface.renameColumn(table, 'job_card_id_int', 'job_card_id', { transaction });

        const allowNull = table === 'invoices';
        await queryInterface.changeColumn(
          table,
          'job_card_id',
          { type: Sequelize.INTEGER, allowNull },
          { transaction }
        );

        if (table === 'job_card_processes' || table === 'production_reports') {
          await queryInterface.changeColumn(
            table,
            'job_card_id',
            { type: Sequelize.INTEGER, allowNull: false },
            { transaction }
          );
        }
      }

      await queryInterface.removeConstraint('job_cards', 'job_cards_pkey', { transaction });
      await queryInterface.removeColumn('job_cards', 'id', { transaction });
      await queryInterface.renameColumn('job_cards', 'id_int', 'id', { transaction });

      await queryInterface.addConstraint('job_cards', {
        fields: ['id'],
        type: 'primary key',
        name: 'job_cards_pkey',
        transaction,
      });

      for (const table of CHILD_TABLES) {
        await queryInterface.addConstraint(table, {
          fields: ['job_card_id'],
          type: 'foreign key',
          name: `${table}_job_card_id_fkey`,
          references: { table: 'job_cards', field: 'id' },
          onUpdate: 'CASCADE',
          onDelete: table === 'job_card_processes' ? 'CASCADE' : 'SET NULL',
          transaction,
        });
      }

      await queryInterface.sequelize.query(
        `SELECT setval(pg_get_serial_sequence('job_cards', 'id'), COALESCE((SELECT MAX(id) FROM job_cards), 1));`,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Down migration not supported for job card integer ID conversion.');
  },
};
