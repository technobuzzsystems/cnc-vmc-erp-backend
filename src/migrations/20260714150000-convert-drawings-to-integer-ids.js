'use strict';

const CHILD_TABLES = ['estimations', 'job_cards'];

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, Sequelize) {
    const transaction = await queryInterface.sequelize.transaction();

    try {
      for (const table of CHILD_TABLES) {
        await queryInterface.sequelize.query(
          `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${table}_drawing_id_fkey";`,
          { transaction }
        );
      }

      await queryInterface.addColumn(
        'drawings',
        'id_int',
        { type: Sequelize.INTEGER, autoIncrement: true },
        { transaction }
      );

      await queryInterface.addColumn(
        'drawings',
        'drawing_code',
        { type: Sequelize.STRING(20), allowNull: true },
        { transaction }
      );

      await queryInterface.sequelize.query(
        `UPDATE drawings SET drawing_code = 'DRW-' || LPAD(id_int::text, 6, '0') WHERE drawing_code IS NULL;`,
        { transaction }
      );

      await queryInterface.changeColumn(
        'drawings',
        'drawing_code',
        { type: Sequelize.STRING(20), allowNull: false },
        { transaction }
      );

      for (const table of CHILD_TABLES) {
        await queryInterface.addColumn(
          table,
          'drawing_id_int',
          { type: Sequelize.INTEGER, allowNull: true },
          { transaction }
        );

        await queryInterface.sequelize.query(
          `UPDATE "${table}" AS child
           SET drawing_id_int = drawing.id_int
           FROM drawings AS drawing
           WHERE child.drawing_id IS NOT NULL
             AND child.drawing_id::text = drawing.id::text;`,
          { transaction }
        );

        await queryInterface.removeColumn(table, 'drawing_id', { transaction });
        await queryInterface.renameColumn(table, 'drawing_id_int', 'drawing_id', { transaction });

        await queryInterface.changeColumn(
          table,
          'drawing_id',
          { type: Sequelize.INTEGER, allowNull: true },
          { transaction }
        );
      }

      await queryInterface.removeConstraint('drawings', 'drawings_pkey', { transaction });
      await queryInterface.removeColumn('drawings', 'id', { transaction });
      await queryInterface.renameColumn('drawings', 'id_int', 'id', { transaction });

      await queryInterface.addConstraint('drawings', {
        fields: ['id'],
        type: 'primary key',
        name: 'drawings_pkey',
        transaction,
      });

      for (const table of CHILD_TABLES) {
        await queryInterface.addConstraint(table, {
          fields: ['drawing_id'],
          type: 'foreign key',
          name: `${table}_drawing_id_fkey`,
          references: { table: 'drawings', field: 'id' },
          onUpdate: 'CASCADE',
          onDelete: 'SET NULL',
          transaction,
        });
      }

      await queryInterface.addIndex('drawings', ['drawing_code'], {
        name: 'drawings_drawing_code_unique',
        unique: true,
        transaction,
      });

      await queryInterface.sequelize.query(
        `SELECT setval(pg_get_serial_sequence('drawings', 'id'), COALESCE((SELECT MAX(id) FROM drawings), 1));`,
        { transaction }
      );

      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  },

  async down() {
    throw new Error('Down migration not supported for drawing integer ID conversion.');
  },
};
